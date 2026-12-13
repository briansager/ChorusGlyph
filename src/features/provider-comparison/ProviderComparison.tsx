import { displayRomanization, prepareReadableText } from '../../domain/romanization/romanization-display'
import { Icon, type IconName } from '../../shared/ui/Icon'
import { useRef, useState } from 'react'
import type { RomanizationCache } from '../../domain/romanization/romanization-cache'
import { createRomanizationCacheKey } from '../../domain/romanization/romanization-cache-key'
import type { RomanizerProvider } from '../../domain/romanization/romanizer-provider'
import { detectComparisonLanguage, resolveComparisonLanguage, type ComparisonLanguage, type HanLanguageHint } from './comparison-language'

type ComparisonStatus = 'supported' | 'unsupported' | 'loading' | 'complete' | 'cached' | 'error'

type ComparisonResult = {
  status: ComparisonStatus
  reading?: string
  readableText?: string
  error?: string
}

type ProviderComparisonProps = {
  providers: readonly RomanizerProvider[]
  cache: RomanizationCache
}

const examples = [
  { label: 'Japanese', text: '青い朝が来る' },
  { label: 'Korean', text: '푸른 아침이 와요' },
  { label: 'Chinese', text: '蓝色的早晨来了' },
  { label: 'Thai', text: 'สวัสดีตอนเช้า' },
]

function isNetworkProvider(provider: RomanizerProvider): boolean {
  return provider.id === 'azure-transliteration'
}

function statusLabel(status: ComparisonStatus): string {
  if (status === 'unsupported') return 'Not supported'
  if (status === 'loading') return 'Generating reading…'
  if (status === 'cached') return 'Cached locally'
  if (status === 'error') return 'Error'
  if (status === 'complete') return 'Reading generated'
  return 'Ready to compare'
}

function statusIcon(status: ComparisonStatus): IconName {
  return ({ supported: 'supported', unsupported: 'unsupported', loading: 'loading', complete: 'supported', cached: 'cached', error: 'error' } as const)[status]
}

function languageStatusLabel(detectedLanguage: ComparisonLanguage, comparisonLanguage: ComparisonLanguage): string {
  if (detectedLanguage === 'chinese' && comparisonLanguage === 'ambiguous') return 'Japanese or Chinese — please choose'
  if (detectedLanguage === 'chinese') return `${comparisonLanguage === 'japanese' ? 'Japanese' : 'Chinese'} selected · Han-only text`
  if (comparisonLanguage === 'japanese') return 'Japanese detected'
  if (comparisonLanguage === 'chinese') return 'Chinese detected'
  if (comparisonLanguage === 'korean') return 'Korean detected'
  if (comparisonLanguage === 'thai') return 'Thai detected'
  return 'Language not detected'
}

export function ProviderComparison({ providers, cache }: ProviderComparisonProps) {
  const [inputText, setInputText] = useState(examples[0].text)
  const [hanLanguageHint, setHanLanguageHint] = useState<HanLanguageHint>('japanese')
  const [results, setResults] = useState<Record<string, ComparisonResult>>({})
  const [readingDisplay, setReadingDisplay] = useState('readable')
  const [isComparing, setIsComparing] = useState(false)
  const runIdRef = useRef(0)

  const invalidateCurrentRun = () => {
    runIdRef.current += 1
    setIsComparing(false)
  }

  const updateInputText = (text: string, nextHanLanguageHint?: HanLanguageHint) => {
    invalidateCurrentRun()
    setInputText(text)
    setHanLanguageHint(nextHanLanguageHint)
    setResults({})
  }

  const detectedLanguage = detectComparisonLanguage(inputText)
  const comparisonLanguage = resolveComparisonLanguage(inputText, hanLanguageHint)
  const isComparisonBlocked = !inputText.trim() || comparisonLanguage === 'ambiguous'

  const providerMatchesLanguage = (provider: RomanizerProvider, language: ComparisonLanguage): boolean => {
    if (language === 'japanese' && provider.id === 'chinese-pinyin-pro') return false
    if (language === 'japanese' && provider.id === 'japanese-kuroshiro') return true
    if (language === 'chinese' && provider.id === 'japanese-kuroshiro') return false
    if (language === 'chinese' && provider.id === 'chinese-pinyin-pro') return true
    if (language === 'korean') return provider.id === 'korean-local'
    if (language === 'thai') return provider.id === 'azure-transliteration'
    if (language === 'ambiguous' && (provider.id === 'japanese-kuroshiro' || provider.id === 'chinese-pinyin-pro')) return false
    try {
      return provider.supports({ text: inputText })
    } catch {
      return false
    }
  }

  const providerMatchesCurrentLanguage = (provider: RomanizerProvider): boolean => {
    return comparisonLanguage !== 'ambiguous' && providerMatchesLanguage(provider, comparisonLanguage)
  }

  const getInitialStatus = (provider: RomanizerProvider): ComparisonStatus => {
    if (!inputText.trim() || comparisonLanguage === 'unknown') return 'unsupported'
    if (comparisonLanguage === 'ambiguous' && (provider.id === 'japanese-kuroshiro' || provider.id === 'chinese-pinyin-pro')) {
      return 'unsupported'
    }
    return providerMatchesLanguage(provider, comparisonLanguage) ? 'supported' : 'unsupported'
  }

  const runProvider = async (provider: RomanizerProvider, text: string, runId: number) => {
    const isCurrentRun = () => runIdRef.current === runId
    if (!isCurrentRun()) return

    setResults((current) => ({ ...current, [provider.id]: { status: 'loading' } }))
    const providerVersion = provider.version ?? '1.0.0'
    const cacheKey = createRomanizationCacheKey({
      sourceId: 'provider-comparison',
      originalText: text,
      providerId: provider.id,
      providerVersion,
    })

    try {
      const cachedEntry = await cache.get(cacheKey)
      if (!isCurrentRun()) return
      if (cachedEntry?.originalText === text) {
        const readableText = await prepareReadableText(provider, { text }, cachedEntry.romanizedText, cachedEntry.readableText)
        if (!isCurrentRun()) return
        setResults((current) => ({
          ...current,
          [provider.id]: { status: 'cached', reading: cachedEntry.romanizedText, readableText },
        }))
        return
      }

      const result = await provider.romanize({ text })
      if (!isCurrentRun()) return
      if (result.status !== 'complete') {
        setResults((current) => ({ ...current, [provider.id]: { status: 'unsupported' } }))
        return
      }

      const now = Date.now()
      try {
        await cache.set(cacheKey, {
          cacheKey,
          sourceId: 'provider-comparison',
          providerId: provider.id,
          providerVersion,
          originalText: text,
          romanizedText: result.romanizedText,
          ...(result.readableText === undefined ? {} : { readableText: result.readableText }),
          createdAt: now,
          updatedAt: now,
        })
      } catch {
        // Optional local cache
      }
      if (!isCurrentRun()) return
      setResults((current) => ({ ...current, [provider.id]: { status: 'complete', reading: result.romanizedText, readableText: result.readableText } }))
    } catch (error) {
      if (!isCurrentRun()) return
      setResults((current) => ({
        ...current,
        [provider.id]: {
          status: 'error',
          error: error instanceof Error ? error.message : 'Comparison failed.',
        },
      }))
    }
  }

  const compareProviders = async () => {
    if (isComparing || isComparisonBlocked) return

    const text = inputText
    const runId = ++runIdRef.current
    const supportedProviders = providers.filter((provider) => Boolean(text.trim()) && providerMatchesCurrentLanguage(provider))

    setIsComparing(true)
    setResults(Object.fromEntries(providers.map((provider) => [
      provider.id,
      { status: supportedProviders.includes(provider) ? 'loading' : 'unsupported' },
    ])))

    await Promise.all(supportedProviders.map((provider) => runProvider(provider, text, runId)))

    if (runIdRef.current === runId) setIsComparing(false)
  }

  const retryProvider = async (provider: RomanizerProvider) => {
    if (isComparing || results[provider.id]?.status === 'loading' || !providerMatchesCurrentLanguage(provider)) return
    const runId = ++runIdRef.current
    await runProvider(provider, inputText, runId)
  }

  const clearComparison = () => {
    invalidateCurrentRun()
    setResults({})
  }

  return (
    <section id="comparison" className="space-y-4" aria-label="Provider comparison">
      <div className="space-y-2.5">
        <label htmlFor="provider-comparison-input" className="field-label">
          Original test text
          <textarea
            id="provider-comparison-input"
            aria-label="Original test text"
            value={inputText}
            onChange={(event) => updateInputText(event.target.value)}
            rows={2}
            className="field-textarea"
          />
        </label>

        <div className="segmented-bar" role="group" aria-label="Try sample text">
          {examples.map((example) => (
            <button
              key={example.label}
              type="button"
              className="segmented-btn"
              data-active={inputText === example.text}
              onClick={() => updateInputText(example.text, example.label === 'Japanese' ? 'japanese' : example.label === 'Chinese' ? 'chinese' : undefined)}
            >
              {example.label}
            </button>
          ))}
        </div>

        {detectedLanguage === 'chinese' && (
          <fieldset className="mode-radio-list" aria-label="Han-only language choice">
            <legend className={`text-xs font-medium mb-1 ${comparisonLanguage === 'ambiguous' ? 'text-amber-300' : 'text-zinc-400'}`}>
              {comparisonLanguage === 'ambiguous' ? 'Japanese or Chinese — choose one' : 'Han-only language'}
            </legend>
            <div className="grid grid-cols-2 gap-2">
              {(['japanese', 'chinese'] as const).map((language) => {
                const isActive = hanLanguageHint === language
                return (
                  <label key={language} className="mode-radio-item">
                    <input
                      type="radio"
                      name="han-only-language"
                      value={language}
                      aria-label={language === 'japanese' ? 'Choose Japanese' : 'Choose Chinese'}
                      checked={isActive}
                      onChange={() => {
                        invalidateCurrentRun()
                        setHanLanguageHint(language)
                        setResults({})
                      }}
                    />
                    <span>{language === 'japanese' ? 'Japanese' : 'Chinese'}</span>
                  </label>
                )
              })}
            </div>
          </fieldset>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => void compareProviders()}
            disabled={isComparing || isComparisonBlocked}
            className="btn-accent"
          >
            <Icon name={isComparing ? 'loading' : 'compare'} />
            <span>{isComparing ? 'Comparing…' : 'Compare providers'}</span>
          </button>
          <button type="button" onClick={clearComparison} className="btn-subtle">
            Clear comparison
          </button>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 text-xs text-zinc-400">
        <p className="m-0" aria-live="polite" aria-label="Detected language">
          {languageStatusLabel(detectedLanguage, comparisonLanguage)}
        </p>
        <select
          aria-label="Comparison reading display"
          value={readingDisplay}
          onChange={event => setReadingDisplay(event.target.value)}
          className="lang-select !min-h-8 !py-1 !text-xs"
        >
          <option value="readable">Readable</option>
          <option value="raw">Raw</option>
        </select>
      </div>

      <p role="status" className="sr-only">
        {isComparing ? 'Generating available readings.' : Object.keys(results).length ? 'Comparison updated.' : ''}
      </p>

      <div className="space-y-2.5">
        {providers.filter((provider) => getInitialStatus(provider) !== 'unsupported').map((provider) => {
          const result = results[provider.id]
          const status = result?.status ?? getInitialStatus(provider)
          return (
            <article key={provider.id} className="item-surface space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="m-0 font-display text-sm font-bold text-white">{provider.displayName}</h3>
                  <p className="m-0 text-xs text-zinc-500">{isNetworkProvider(provider) ? 'Online' : 'Local'}</p>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs text-zinc-400">
                  <Icon name={statusIcon(status)} />
                  <span>{status === 'complete' && !result?.reading?.trim() ? 'Completed without a reading' : statusLabel(status)}</span>
                </span>
              </div>
              {(status === 'complete' || status === 'cached') && (
                <p className="m-0 pt-1 text-base font-medium text-emerald-300">
                  {result?.reading?.trim()
                    ? readingDisplay === 'raw'
                      ? result.reading
                      : displayRomanization(result.reading, result.readableText)
                    : 'No reading returned'}
                </p>
              )}
              {result?.error && <p role="alert" className="status-error-text"><Icon name="error" /> {result.error}</p>}
              {result?.status === 'error' && (
                <button type="button" onClick={() => void retryProvider(provider)} disabled={isComparing} className="btn-subtle">
                  Retry {provider.displayName}
                </button>
              )}
              <details className="help-disclosure">
                <summary>Details</summary>
                <p className="helper-text">{provider.id} · v{provider.version ?? 'unspecified'}</p>
                {isNetworkProvider(provider) && <p className="helper-text">Network-generated through the configured Worker</p>}
              </details>
            </article>
          )
        })}
      </div>

      {providers.some((provider) => getInitialStatus(provider) === 'unsupported') && (
        <div className="space-y-2 border-t border-white/10 pt-3">
          <h3 className="m-0 text-xs font-semibold text-zinc-400">Unavailable for this text</h3>
          {providers.filter((provider) => getInitialStatus(provider) === 'unsupported').map((provider) => (
            <article key={provider.id} className="provider-unavailable flex items-center justify-between gap-2 text-xs text-zinc-500">
              <h4 className="m-0 font-medium text-zinc-400">{provider.displayName}</h4>
              <span>{isNetworkProvider(provider) ? 'Online' : 'Local'} · Not supported</span>
            </article>
          ))}
        </div>
      )}
    </section>
  )
}
