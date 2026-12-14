import { useEffect, useRef, useState } from 'react';

const INTRO_SESSION_KEY = 'nearme-intro-seen';
const INTRO_DURATION_MS = 5000;
const EXIT_DURATION_MS = 500;
const INTRO_TITLE = 'Near Me Ai Assistant';
const INTRO_TITLE_WORDS = ['Near', 'Me', 'Ai', 'Assistant'];

function hasSeenIntro(): boolean {
  try {
    return sessionStorage.getItem(INTRO_SESSION_KEY) === 'true';
  } catch {
    return false;
  }
}

function markIntroSeen(): void {
  try {
    sessionStorage.setItem(INTRO_SESSION_KEY, 'true');
  } catch {
    // The intro remains available if sessionStorage is blocked.
  }
}

export function IntroScreen() {
  const [isVisible, setIsVisible] = useState(() => !hasSeenIntro());
  const [isExiting, setIsExiting] = useState(false);
  const exitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const introTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!isVisible) return;

    markIntroSeen();
    const prefersReducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches;

    introTimerRef.current = setTimeout(
      () => {
        setIsExiting(true);
        exitTimerRef.current = setTimeout(
          () => setIsVisible(false),
          prefersReducedMotion ? 0 : EXIT_DURATION_MS,
        );
      },
      INTRO_DURATION_MS,
    );

    return () => {
      if (introTimerRef.current) clearTimeout(introTimerRef.current);
      if (exitTimerRef.current) clearTimeout(exitTimerRef.current);
    };
  }, [isVisible]);

  const enterApp = () => {
    if (introTimerRef.current) clearTimeout(introTimerRef.current);
    if (exitTimerRef.current) clearTimeout(exitTimerRef.current);

    const prefersReducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches;
    setIsExiting(true);
    exitTimerRef.current = setTimeout(
      () => setIsVisible(false),
      prefersReducedMotion ? 0 : EXIT_DURATION_MS,
    );
  };

  if (!isVisible) return null;

  return (
    <section
      className={`intro-screen ${isExiting ? 'intro-screen--exiting' : ''}`}
      aria-labelledby="intro-title"
    >
      <div className="intro-particles" aria-hidden="true">
        {Array.from({ length: 14 }, (_, index) => (
          <span key={index} className={`intro-particle intro-particle--${index + 1}`} />
        ))}
      </div>
      <div className="intro-orbits" aria-hidden="true">
        <span className="intro-orbit intro-orbit--one" />
        <span className="intro-orbit intro-orbit--two" />
        <span className="intro-orbit intro-orbit--three" />
      </div>

      <button
        type="button"
        className="intro-skip"
        onClick={enterApp}
        aria-label="Skip opening screen"
      >
        Skip
      </button>

      <div className="intro-content">
        <img
          src="/nearme-intro-logo.svg"
          alt="NearMe location pin and glowing rings"
          className="intro-logo"
          width="440"
          height="280"
        />
        <h1 id="intro-title" className="intro-title" aria-label={INTRO_TITLE}>
          {INTRO_TITLE_WORDS.map((word, wordIndex) => (
            <span
              key={word}
              className={`intro-title-word ${
                wordIndex === 1 ? 'intro-title-word--near-me-gap' : ''
              }`}
              aria-hidden="true"
            >
              {Array.from(word).map((character, characterIndex) => {
                const globalIndex =
                  INTRO_TITLE_WORDS.slice(0, wordIndex).reduce(
                    (total, previousWord) => total + previousWord.length + 1,
                    0,
                  ) + characterIndex;
                const revealIndex = INTRO_TITLE.length - globalIndex - 1;
                return (
                  <span
                    key={`${character}-${globalIndex}`}
                    className="intro-title-letter"
                    style={{ animationDelay: `${420 + revealIndex * 72}ms` }}
                  >
                    {character}
                  </span>
                );
              })}
            </span>
          ))}
        </h1>
        <button
          type="button"
          className="intro-start"
          onClick={enterApp}
          aria-label="Start NearMe AI Assistant"
        >
          Start
        </button>
      </div>
    </section>
  );
}
