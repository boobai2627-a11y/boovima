import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type Unsubscribe,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  firebaseAuth,
  firestoreDb,
  getFirebaseConfigError,
  googleAuthProvider,
  isFirebaseConfigured,
} from '../config/firebase';
import type {
  ChatMessage,
  PlaceResult,
  RecentSearch,
  SavedMapLocation,
  SavedMapLocationInput,
  ThemeMode,
} from '../types/business';
import {
  DURATION_OPTIONS,
  type AuthUser,
  type InviteValidationResult,
  type RemoteShareSession,
  type SharingDurationOption,
  type SharedCoords,
} from './locationSharing';

export interface UserPreferences {
  theme?: ThemeMode;
  defaultRadiusMeters?: number;
}

function requireFirebase() {
  const configError = getFirebaseConfigError();
  if (configError || !isFirebaseConfigured() || !firebaseAuth || !firestoreDb) {
    throw new Error(
      configError ||
        'Firebase is not configured. Check your VITE_FIREBASE_* values in .env.local.',
    );
  }
  return { auth: firebaseAuth, db: firestoreDb };
}

function isLocalhostOrigin(origin: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
}

function formatFirebaseAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  const rawMessage = err instanceof Error ? err.message : '';

  if (
    code === 'auth/configuration-not-found' ||
    /CONFIGURATION_NOT_FOUND/i.test(rawMessage)
  ) {
    return 'Firebase Authentication is not enabled yet for this project (auth/configuration-not-found). Open Firebase Console -> Authentication -> click Get started, enable Email/Password and Google under Sign-in method, and confirm localhost is listed under Authorized domains.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'An account with this email already exists. Please sign in instead.';
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found'
  ) {
    return 'Invalid email or password.';
  }
  if (code === 'auth/weak-password') {
    return 'Password must be at least 6 characters.';
  }
  if (code === 'auth/popup-closed-by-user') {
    return 'Google sign-in popup was closed before completing.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'This domain is not authorized in Firebase Authentication -> Settings -> Authorized domains. Add localhost and your deployed domain there.';
  }
  if (code === 'auth/operation-not-allowed') {
    return 'This sign-in provider is not enabled in Firebase Console -> Authentication -> Sign-in method.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Network error while contacting Firebase Authentication. Check your internet connection and try again.';
  }
  if (
    code === 'permission-denied' ||
    /Missing or insufficient permissions/i.test(rawMessage)
  ) {
    return 'Authentication succeeded, but Cloud Firestore blocked access (permission-denied). Publish the rules from nearme-ai/firestore.rules in Firebase Console -> Firestore Database -> Rules.';
  }
  return rawMessage || 'Firebase authentication failed.';
}

async function upsertUserProfile(user: User, phone?: string): Promise<AuthUser> {
  const { db } = requireFirebase();
  const userRef = doc(db, 'users', user.uid);
  const existing = await getDoc(userRef).catch(() => null);
  const existingPhone = existing?.exists()
    ? String(existing.data()?.phone || '')
    : '';
  const resolvedName =
    user.displayName?.trim() ||
    (existing?.exists() ? String(existing.data()?.name || '') : '') ||
    user.email?.split('@')[0] ||
    'NearMe User';
  const resolvedPhone = (phone ?? existingPhone) || user.phoneNumber || '';

  await setDoc(
    userRef,
    {
      uid: user.uid,
      name: resolvedName,
      email: user.email || '',
      phone: resolvedPhone,
      updatedAt: Date.now(),
      ...(existing?.exists() ? {} : { createdAt: Date.now() }),
    },
    { merge: true },
  );

  return {
    id: user.uid,
    name: resolvedName,
    email: user.email || '',
    phone: resolvedPhone,
  };
}

export function subscribeToAuth(
  onUserChange: (user: AuthUser | null) => void,
): Unsubscribe {
  if (!isFirebaseConfigured() || !firebaseAuth) {
    onUserChange(null);
    return () => undefined;
  }

  return onAuthStateChanged(firebaseAuth, async (fbUser) => {
    if (!fbUser) {
      onUserChange(null);
      return;
    }
    try {
      const profile = await upsertUserProfile(fbUser);
      onUserChange(profile);
    } catch {
      onUserChange({
        id: fbUser.uid,
        name: fbUser.displayName || fbUser.email?.split('@')[0] || 'NearMe User',
        email: fbUser.email || '',
        phone: fbUser.phoneNumber || '',
      });
    }
  });
}

export async function registerWithFirebaseEmail(params: {
  name: string;
  phone: string;
  email: string;
  password: string;
}): Promise<AuthUser> {
  const { auth } = requireFirebase();
  try {
    const cred = await createUserWithEmailAndPassword(
      auth,
      params.email.trim(),
      params.password,
    );
    if (params.name.trim()) {
      await updateProfile(cred.user, { displayName: params.name.trim() });
    }
    return await upsertUserProfile(cred.user, params.phone.trim());
  } catch (err) {
    throw new Error(formatFirebaseAuthError(err));
  }
}

export async function loginWithFirebaseEmail(params: {
  email: string;
  password: string;
}): Promise<AuthUser> {
  const { auth } = requireFirebase();
  try {
    const cred = await signInWithEmailAndPassword(
      auth,
      params.email.trim(),
      params.password,
    );
    return await upsertUserProfile(cred.user);
  } catch (err) {
    throw new Error(formatFirebaseAuthError(err));
  }
}

export async function loginWithFirebaseGoogle(): Promise<AuthUser> {
  const { auth } = requireFirebase();
  try {
    const cred = await signInWithPopup(auth, googleAuthProvider);
    return await upsertUserProfile(cred.user);
  } catch (err) {
    throw new Error(formatFirebaseAuthError(err));
  }
}

export async function logoutFromFirebase(): Promise<void> {
  if (!firebaseAuth) return;
  await signOut(firebaseAuth);
}

// ---------- User Preferences in Cloud Firestore ----------

export async function fetchUserPreferences(
  uid: string,
): Promise<UserPreferences | null> {
  const { db } = requireFirebase();
  const snap = await getDoc(doc(db, 'users', uid));
  if (!snap.exists()) return null;
  const data = snap.data();
  return {
    theme: data.theme === 'light' || data.theme === 'dark' ? data.theme : undefined,
    defaultRadiusMeters:
      typeof data.defaultRadiusMeters === 'number'
        ? data.defaultRadiusMeters
        : undefined,
  };
}

export async function saveUserPreferences(
  uid: string,
  prefs: UserPreferences,
): Promise<void> {
  const { db } = requireFirebase();
  await setDoc(
    doc(db, 'users', uid),
    {
      ...prefs,
      updatedAt: Date.now(),
    },
    { merge: true },
  );
}

// ---------- Favorites in Cloud Firestore ----------

export function subscribeUserFavorites(
  uid: string,
  onData: (items: PlaceResult[]) => void,
): Unsubscribe {
  const { db } = requireFirebase();
  const q = query(
    collection(db, 'users', uid, 'favorites'),
    orderBy('savedAt', 'desc'),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: PlaceResult[] = snapshot.docs.map((d) => {
        const data = d.data() as PlaceResult & { savedAt?: number };
        const { savedAt: _omit, ...place } = data;
        return place;
      });
      onData(items);
    },
    () => undefined,
  );
}

export async function saveFavoriteToFirestore(
  uid: string,
  place: PlaceResult,
): Promise<void> {
  const { db } = requireFirebase();
  await setDoc(doc(db, 'users', uid, 'favorites', place.id), {
    ...place,
    savedAt: Date.now(),
  });
}

export async function removeFavoriteFromFirestore(
  uid: string,
  placeId: string,
): Promise<void> {
  const { db } = requireFirebase();
  await deleteDoc(doc(db, 'users', uid, 'favorites', placeId));
}

// ---------- Private saved map locations in Cloud Firestore ----------

function validateSavedMapLocation(location: SavedMapLocationInput): void {
  if (!location.title.trim() || location.title.trim().length > 100) {
    throw new Error('Location title must be between 1 and 100 characters.');
  }
  if (location.description.length > 500) {
    throw new Error('Location description cannot exceed 500 characters.');
  }
  if (
    !Number.isFinite(location.lat) ||
    location.lat < -90 ||
    location.lat > 90 ||
    !Number.isFinite(location.lon) ||
    location.lon < -180 ||
    location.lon > 180
  ) {
    throw new Error('Location coordinates are invalid.');
  }
}

export function subscribeUserMapLocations(
  uid: string,
  onData: (items: SavedMapLocation[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  const { db } = requireFirebase();
  const q = query(
    collection(db, 'users', uid, 'mapLocations'),
    orderBy('updatedAt', 'desc'),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map(
        (item) => ({ id: item.id, ...item.data() }) as SavedMapLocation,
      );
      onData(items);
    },
    onError,
  );
}

export async function saveMapLocationToFirestore(
  uid: string,
  id: string,
  location: SavedMapLocationInput,
): Promise<void> {
  validateSavedMapLocation(location);
  const { db } = requireFirebase();
  const now = Date.now();
  await setDoc(doc(db, 'users', uid, 'mapLocations', id), {
    ...location,
    title: location.title.trim(),
    description: location.description.trim(),
    createdAt: now,
    updatedAt: now,
  });
}

export async function updateMapLocationInFirestore(
  uid: string,
  id: string,
  location: SavedMapLocationInput,
): Promise<void> {
  validateSavedMapLocation(location);
  const { db } = requireFirebase();
  await updateDoc(doc(db, 'users', uid, 'mapLocations', id), {
    ...location,
    title: location.title.trim(),
    description: location.description.trim(),
    updatedAt: Date.now(),
  });
}

export async function removeMapLocationFromFirestore(
  uid: string,
  id: string,
): Promise<void> {
  const { db } = requireFirebase();
  await deleteDoc(doc(db, 'users', uid, 'mapLocations', id));
}

// ---------- Recent Searches in Cloud Firestore ----------

export function subscribeUserRecentSearches(
  uid: string,
  onData: (items: RecentSearch[]) => void,
): Unsubscribe {
  const { db } = requireFirebase();
  const q = query(
    collection(db, 'users', uid, 'recentSearches'),
    orderBy('timestamp', 'desc'),
    limit(10),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => d.data() as RecentSearch);
      onData(items);
    },
    () => undefined,
  );
}

export async function saveRecentSearchToFirestore(
  uid: string,
  entry: RecentSearch,
): Promise<void> {
  const { db } = requireFirebase();
  await setDoc(doc(db, 'users', uid, 'recentSearches', entry.id), entry);
}

export async function clearRecentSearchesInFirestore(
  uid: string,
  ids: string[],
): Promise<void> {
  const { db } = requireFirebase();
  await Promise.all(
    ids.map((id) => deleteDoc(doc(db, 'users', uid, 'recentSearches', id))),
  );
}

// ---------- Chat Messages in Cloud Firestore ----------

export function subscribeUserChatMessages(
  uid: string,
  onData: (items: ChatMessage[]) => void,
): Unsubscribe {
  const { db } = requireFirebase();
  const q = query(
    collection(db, 'users', uid, 'chatMessages'),
    orderBy('timestamp', 'asc'),
    limit(50),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => d.data() as ChatMessage);
      onData(items);
    },
    () => undefined,
  );
}

export async function saveChatMessageToFirestore(
  uid: string,
  msg: ChatMessage,
): Promise<void> {
  const { db } = requireFirebase();
  // Strip undefined properties so Firestore setDoc always succeeds cleanly
  const cleanMsg: Record<string, unknown> = {
    id: msg.id,
    role: msg.role,
    text: msg.text,
    timestamp: msg.timestamp,
  };
  if (msg.placesPreview && msg.placesPreview.length > 0) {
    cleanMsg.placesPreview = msg.placesPreview;
  }
  if (msg.suggestions && msg.suggestions.length > 0) {
    cleanMsg.suggestions = msg.suggestions;
  }
  if (msg.isError !== undefined) {
    cleanMsg.isError = msg.isError;
  }
  await setDoc(doc(db, 'users', uid, 'chatMessages', msg.id), cleanMsg);
}

export async function clearChatMessagesInFirestore(
  uid: string,
  ids: string[],
): Promise<void> {
  const { db } = requireFirebase();
  await Promise.all(
    ids.map((id) => deleteDoc(doc(db, 'users', uid, 'chatMessages', id))),
  );
}

// ---------- Consent-Based Live Location Sharing in Cloud Firestore ----------

interface FirestoreShareDoc {
  ownerUid: string;
  ownerName: string;
  inviteePhone: string;
  acceptedInviteeUid: string | null;
  acceptedInviteeName: string | null;
  duration: SharingDurationOption;
  status: 'pending_acceptance' | 'accepted_active' | 'declined' | 'expired' | 'stopped';
  createdAt: number;
  expiresAt: number | null;
  lastUpdatedAt: number | null;
  coords: SharedCoords | null;
}

function checkExpired(data: FirestoreShareDoc): boolean {
  const now = Date.now();
  if (
    data.status === 'pending_acceptance' &&
    now - data.createdAt >= 24 * 60 * 60 * 1000
  ) {
    return true;
  }
  if (
    data.status === 'accepted_active' &&
    data.expiresAt !== null &&
    now >= data.expiresAt
  ) {
    return true;
  }
  return false;
}

export async function createFirestoreShareInvite(params: {
  owner: AuthUser;
  friendPhone: string;
  duration: SharingDurationOption;
}): Promise<{ share: RemoteShareSession }> {
  const { db } = requireFirebase();
  const cleanedPhone = params.friendPhone.replace(/[\s()-]/g, '');
  if (!/^(\+?\d{10,15})$/.test(cleanedPhone)) {
    throw new Error('Enter a valid 10–15 digit friend phone number.');
  }

  const shareId = crypto.randomUUID();
  const docData: FirestoreShareDoc = {
    ownerUid: params.owner.id,
    ownerName: params.owner.name,
    inviteePhone: cleanedPhone,
    acceptedInviteeUid: null,
    acceptedInviteeName: null,
    duration: params.duration,
    status: 'pending_acceptance',
    createdAt: Date.now(),
    expiresAt: null,
    lastUpdatedAt: null,
    coords: null,
  };

  await setDoc(doc(db, 'shares', shareId), docData);

  const origin = window.location.origin;
  const inviteUrl = `${origin}/invite/${encodeURIComponent(shareId)}`;

  return {
    share: {
      id: shareId,
      inviteToken: shareId,
      inviteUrl,
      isLocalOnlyLink: isLocalhostOrigin(origin),
      status: 'pending_acceptance',
      duration: params.duration,
      ownerName: params.owner.name,
      acceptedInviteeName: null,
      expiresAt: null,
      lastUpdatedAt: null,
      coords: null,
    },
  };
}

export async function fetchFirestoreInviteDetails(
  shareId: string,
  currentUid: string,
): Promise<InviteValidationResult> {
  const { db } = requireFirebase();
  const ref = doc(db, 'shares', shareId);
  const snap = await getDoc(ref);

  if (!snap.exists()) {
    throw new Error('Invalid invitation link or code.');
  }

  const data = snap.data() as FirestoreShareDoc;
  if (checkExpired(data)) {
    await updateDoc(ref, { status: 'expired', coords: null }).catch(() => undefined);
    return {
      shareId,
      ownerName: data.ownerName,
      duration: data.duration,
      status: 'expired',
      expiresAt: data.expiresAt,
      isCreator: data.ownerUid === currentUid,
    };
  }

  const alreadyUsed =
    Boolean(data.acceptedInviteeUid) && data.acceptedInviteeUid !== currentUid;

  return {
    shareId,
    ownerName: data.ownerName,
    duration: data.duration,
    status: alreadyUsed ? 'already_used' : data.status,
    expiresAt: data.expiresAt,
    isCreator: data.ownerUid === currentUid,
  };
}

export async function acceptFirestoreInvite(
  shareId: string,
  user: AuthUser,
): Promise<RemoteShareSession> {
  const { db } = requireFirebase();
  const ref = doc(db, 'shares', shareId);
  const snap = await getDoc(ref);

  if (!snap.exists()) {
    throw new Error('Invitation not found.');
  }

  const data = snap.data() as FirestoreShareDoc;
  if (checkExpired(data)) {
    await updateDoc(ref, { status: 'expired', coords: null }).catch(() => undefined);
    throw new Error('This invitation has expired.');
  }
  if (data.status === 'stopped' || data.status === 'declined') {
    throw new Error(`This invitation has been ${data.status}.`);
  }
  if (data.ownerUid === user.id) {
    throw new Error('The invitation creator cannot accept their own invite.');
  }
  if (data.acceptedInviteeUid && data.acceptedInviteeUid !== user.id) {
    throw new Error('This invitation was already accepted by another user.');
  }

  const durationDef = DURATION_OPTIONS.find((d) => d.id === data.duration);
  const expiresAt = durationDef?.ms ? Date.now() + durationDef.ms : null;

  await updateDoc(ref, {
    acceptedInviteeUid: user.id,
    acceptedInviteeName: user.name,
    status: 'accepted_active',
    expiresAt,
  });

  return {
    id: shareId,
    status: 'accepted_active',
    duration: data.duration,
    ownerName: data.ownerName,
    acceptedInviteeName: user.name,
    expiresAt,
    lastUpdatedAt: data.lastUpdatedAt,
    coords: data.coords,
  };
}

export async function declineFirestoreInvite(shareId: string): Promise<void> {
  const { db } = requireFirebase();
  await updateDoc(doc(db, 'shares', shareId), {
    status: 'declined',
    coords: null,
    expiresAt: null,
  });
}

export async function publishFirestoreLocation(
  shareId: string,
  coords: SharedCoords,
): Promise<number> {
  const { db } = requireFirebase();
  const now = Date.now();
  await updateDoc(doc(db, 'shares', shareId), {
    coords,
    lastUpdatedAt: now,
  });
  return now;
}

export async function stopFirestoreShare(shareId: string): Promise<void> {
  const { db } = requireFirebase();
  await updateDoc(doc(db, 'shares', shareId), {
    status: 'stopped',
    coords: null,
    expiresAt: null,
  });
}

export function subscribeFirestoreShare(
  shareId: string,
  onUpdate: (session: RemoteShareSession) => void,
): Unsubscribe {
  const { db } = requireFirebase();
  const ref = doc(db, 'shares', shareId);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) return;
      const data = snap.data() as FirestoreShareDoc;
      if (checkExpired(data)) {
        updateDoc(ref, { status: 'expired', coords: null }).catch(() => undefined);
        onUpdate({
          id: shareId,
          status: 'expired',
          duration: data.duration,
          ownerName: data.ownerName,
          acceptedInviteeName: data.acceptedInviteeName,
          expiresAt: data.expiresAt,
          lastUpdatedAt: data.lastUpdatedAt,
          coords: null,
        });
        return;
      }

      onUpdate({
        id: shareId,
        status: data.status,
        duration: data.duration,
        ownerName: data.ownerName,
        acceptedInviteeName: data.acceptedInviteeName,
        expiresAt: data.expiresAt,
        lastUpdatedAt: data.lastUpdatedAt,
        coords: data.status === 'accepted_active' ? data.coords : null,
      });
    },
    () => undefined,
  );
}
