import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Check, Eye, HelpCircle, RotateCcw, Send } from 'lucide-react';
import {
  formatMaskedWord,
  type WireWordToken,
  type WordGuessResult,
} from '../../core/curriculum';

export type WordRevealState = 'masked' | 'decoded' | 'revealed';

export interface MaskedWordState {
  status: WordRevealState;
  peekedCount: number;
}

export interface MaskedTranscriptProps {
  words: readonly WireWordToken[];
  wordStates: readonly MaskedWordState[];
  currentWordIndex: number;
  activePlayWordIndex: number | null;
  onSelectWord: (wordIndex: number) => void;
  onSubmitWordGuess: (wordIndex: number, guess: string) => WordGuessResult;
  onReplayWord: (wordIndex: number) => void;
  onPeekLetter: (wordIndex: number) => void;
  onRevealWord: (wordIndex: number) => void;
  onRevealAll: () => void;
}

export function MaskedTranscript({
  words,
  wordStates,
  currentWordIndex,
  activePlayWordIndex,
  onSelectWord,
  onSubmitWordGuess,
  onReplayWord,
  onPeekLetter,
  onRevealWord,
  onRevealAll,
}: MaskedTranscriptProps) {
  const [guessInput, setGuessInput] = useState('');
  const [feedback, setFeedback] = useState<{
    wordIndex: number;
    matched: boolean;
    charMatches: boolean[];
    guessText: string;
  } | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);

  const currentWord = words[currentWordIndex] ?? null;
  const currentState = wordStates[currentWordIndex] ?? { status: 'masked', peekedCount: 0 };
  const allUnmasked =
    words.length > 0 && wordStates.every((st) => st.status !== 'masked');

  useEffect(() => {
    setGuessInput('');
    setFeedback(null);
  }, [currentWordIndex, words]);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!currentWord || currentState.status !== 'masked') return;
    if (guessInput.trim().length === 0) return;

    const result = onSubmitWordGuess(currentWord.index, guessInput);
    if (result.matched) {
      setGuessInput('');
      setFeedback({
        wordIndex: currentWord.index,
        matched: true,
        charMatches: result.charMatches,
        guessText: result.normalizedGuess,
      });
    } else {
      setFeedback({
        wordIndex: currentWord.index,
        matched: false,
        charMatches: result.charMatches,
        guessText: result.normalizedGuess,
      });
      inputRef.current?.select();
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Masked word tape */}
      <div
        className="rounded-xl border p-4"
        style={{
          backgroundColor: 'var(--bg-recessed)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="mb-2.5 flex items-center justify-between gap-2 text-xs">
          <span className="font-mono uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
            Audio-First Transcript
          </span>
          <span className="font-mono" style={{ color: 'var(--text-secondary)' }}>
            {wordStates.filter((s) => s.status === 'decoded').length}/{words.length} copied by ear
          </span>
        </div>

        <div className="flex flex-wrap gap-2" role="list" aria-label="Masked dispatch words">
          {words.map((word) => {
            const state = wordStates[word.index] ?? { status: 'masked', peekedCount: 0 };
            const isSelected = word.index === currentWordIndex;
            const isPlaying = word.index === activePlayWordIndex;
            const display = formatMaskedWord(word, state.status, state.peekedCount);

            let borderColor = 'var(--border-subtle)';
            let backgroundColor = 'var(--bg-panel)';
            let textColor = 'var(--text-primary)';

            if (state.status === 'decoded') {
              borderColor = 'var(--signal-ok)';
              textColor = 'var(--signal-ok)';
            } else if (state.status === 'revealed') {
              borderColor = 'var(--accent)';
              textColor = 'var(--accent)';
            }

            if (isPlaying) {
              borderColor = 'var(--accent)';
              backgroundColor = 'var(--bg-elevated)';
            } else if (isSelected) {
              borderColor = 'var(--border-strong)';
              backgroundColor = 'var(--bg-elevated)';
            }

            return (
              <button
                key={word.index}
                type="button"
                role="listitem"
                onClick={() => onSelectWord(word.index)}
                aria-current={isSelected ? 'true' : undefined}
                aria-label={`Word ${word.index + 1}, ${word.normalized.length} characters, ${state.status}`}
                className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 font-mono text-sm font-semibold tracking-wider transition-colors cursor-pointer"
                style={{
                  backgroundColor,
                  borderColor,
                  color: textColor,
                  boxShadow: isPlaying ? 'var(--accent-glow)' : 'none',
                }}
              >
                <span>{display}</span>
                {state.status === 'decoded' && (
                  <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Word Guess & Assist Controls */}
      {!allUnmasked && currentWord && (
        <div
          className="rounded-xl border p-4"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <form onSubmit={handleSubmit} className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="flex-1">
              <label htmlFor="daily-wire-guess" className="sr-only">
                Type word {currentWord.index + 1} ({currentWord.normalized.length} characters)
              </label>
              <input
                ref={inputRef}
                id="daily-wire-guess"
                type="text"
                value={guessInput}
                onChange={(e) => setGuessInput(e.target.value)}
                disabled={currentState.status !== 'masked'}
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                placeholder={
                  currentState.status === 'masked'
                    ? `Word #${currentWord.index + 1} (${currentWord.normalized.length} chars) — type what you heard`
                    : `Word #${currentWord.index + 1} already unmasked`
                }
                className="w-full rounded-lg border px-3.5 py-2.5 font-mono text-sm uppercase tracking-wider outline-none"
                style={{
                  backgroundColor: 'var(--bg-recessed)',
                  borderColor: 'var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                disabled={currentState.status !== 'masked' || guessInput.trim().length === 0}
                className="inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2.5 text-xs font-semibold transition-opacity cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                style={{
                  backgroundColor: 'var(--accent)',
                  borderColor: 'var(--accent)',
                  color: 'var(--bg-recessed)',
                }}
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                Check
              </button>

              <button
                type="button"
                onClick={() => onReplayWord(currentWord.index)}
                className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2.5 text-xs font-medium cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-panel)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Replay Word
              </button>

              <button
                type="button"
                onClick={() => onPeekLetter(currentWord.index)}
                disabled={currentState.status !== 'masked'}
                className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2.5 text-xs font-medium cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                style={{
                  backgroundColor: 'var(--bg-panel)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
                Peek Letter
              </button>

              <button
                type="button"
                onClick={() => onRevealWord(currentWord.index)}
                disabled={currentState.status !== 'masked'}
                className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2.5 text-xs font-medium cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                style={{
                  backgroundColor: 'var(--bg-panel)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                Reveal Word
              </button>

              <button
                type="button"
                onClick={onRevealAll}
                className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2.5 text-xs font-medium cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-panel)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-muted)',
                }}
              >
                Reveal All
              </button>
            </div>
          </form>

          {/* Near-miss per-letter feedback */}
          {feedback && !feedback.matched && feedback.wordIndex === currentWord.index && (
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
              <span style={{ color: 'var(--text-secondary)' }}>
                Not quite — letter match:
              </span>
              <div className="flex items-center gap-1 font-mono">
                {feedback.charMatches.map((ok, idx) => (
                  <span
                    key={idx}
                    className="inline-flex h-6 w-6 items-center justify-center rounded border text-xs font-semibold"
                    style={{
                      backgroundColor: 'var(--bg-recessed)',
                      borderColor: ok ? 'var(--signal-ok)' : 'var(--signal-err)',
                      color: ok ? 'var(--signal-ok)' : 'var(--signal-err)',
                    }}
                  >
                    {feedback.guessText[idx] ?? '·'}
                  </span>
                ))}
              </div>
              {feedback.guessText.length !== currentWord.normalized.length && (
                <span className="font-mono" style={{ color: 'var(--text-muted)' }}>
                  (expected {currentWord.normalized.length} chars)
                </span>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
