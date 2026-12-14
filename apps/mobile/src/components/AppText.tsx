import { Text, type TextProps } from 'react-native';
import { LANGUAGES } from '@anvaddya/shared';
import { useT, type AppLanguage } from '@/i18n/context';
import { useSettings } from '@/features/settings/settings';

type Variant = 'caption' | 'label' | 'body' | 'bodyLg' | 'title' | 'headline';
type Weight = 'regular' | 'medium' | 'bold';
type Tone = 'ink' | 'muted' | 'inverse' | 'primary' | 'danger' | 'success' | 'onTodo';

const SIZE: Record<Variant, string> = {
  caption: 'text-caption',
  label: 'text-label',
  body: 'text-body',
  bodyLg: 'text-body-lg',
  title: 'text-title',
  headline: 'text-headline',
};
/** "Large text" (UX 1.1 §5.8 App settings): every variant one step up. */
export const LARGER: Record<Variant, Variant> = { caption: 'label', label: 'body', body: 'bodyLg', bodyLg: 'title', title: 'headline', headline: 'headline' };
const TONE: Record<Tone, string> = {
  ink: 'text-ink',
  muted: 'text-ink-muted',
  inverse: 'text-ink-inverse',
  primary: 'text-primary',
  danger: 'text-danger',
  success: 'text-success',
  onTodo: 'text-todo-fg',
};

/**
 * Noto Sans per script: Latin and Devanagari ship with the app. Other scripts (Gurmukhi,
 * Gujarati, Bengali) use Android's own Noto fonts until their packs ship, so no family is set.
 */
export function fontFor(lang: AppLanguage, weight: Weight): string | undefined {
  const suffix = weight === 'regular' ? '' : weight === 'medium' ? '-Medium' : '-Bold';
  const script = LANGUAGES.find((l) => l.code === lang)?.script;
  if (script === 'Deva') return `NotoSansDevanagari${suffix}`;
  if (script === 'Latn') return `NotoSans${suffix}`;
  return undefined;
}

export interface AppTextProps extends TextProps {
  variant?: Variant;
  weight?: Weight;
  tone?: Tone;
  className?: string;
  /** Script of this text when it differs from the UI language, e.g. a language's own name. */
  lang?: AppLanguage;
  /** Same-width digits, so prices and totals don't jiggle when they change. */
  tabular?: boolean;
}

/** All app text goes through this, so size, colour and script font stay consistent. */
export function AppText({ variant = 'body', weight = 'regular', tone = 'ink', className = '', style, lang: textLang, tabular, ...rest }: AppTextProps) {
  const { lang } = useT();
  const { settings } = useSettings();
  const size = settings.textSize === 'large' ? LARGER[variant] : variant;
  const family = fontFor(textLang ?? lang, weight);
  return (
    <Text
      // Titles and headlines break into balanced lines (no lonely last word).
      textBreakStrategy={variant === 'title' || variant === 'headline' ? 'balanced' : 'highQuality'}
      lineBreakStrategyIOS="standard"
      {...rest}
      className={`${SIZE[size]} ${TONE[tone]} ${className}`}
      style={[
        family ? { fontFamily: family } : { fontWeight: weight === 'bold' ? '700' : weight === 'medium' ? '500' : '400' },
        tabular ? { fontVariant: ['tabular-nums'] } : null,
        style,
      ]}
    />
  );
}
