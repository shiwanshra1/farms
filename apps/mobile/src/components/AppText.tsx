import { Text, type TextProps } from 'react-native';
import { useT, type AppLanguage } from '@/i18n/context';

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
const TONE: Record<Tone, string> = {
  ink: 'text-ink',
  muted: 'text-ink-muted',
  inverse: 'text-ink-inverse',
  primary: 'text-primary',
  danger: 'text-danger',
  success: 'text-success',
  onTodo: 'text-todo-fg',
};

/** Noto Sans per script: Latin and Devanagari need different font files on Android. */
export function fontFor(lang: AppLanguage, weight: Weight): string {
  const suffix = weight === 'regular' ? '' : weight === 'medium' ? '-Medium' : '-Bold';
  return lang === 'hi' ? `NotoSansDevanagari${suffix}` : `NotoSans${suffix}`;
}

export interface AppTextProps extends TextProps {
  variant?: Variant;
  weight?: Weight;
  tone?: Tone;
  className?: string;
}

/** All app text goes through this, so size, colour and script font stay consistent. */
export function AppText({ variant = 'body', weight = 'regular', tone = 'ink', className = '', style, ...rest }: AppTextProps) {
  const { lang } = useT();
  return (
    <Text
      {...rest}
      className={`${SIZE[variant]} ${TONE[tone]} ${className}`}
      style={[{ fontFamily: fontFor(lang, weight) }, style]}
    />
  );
}
