import { TextInput, View, type TextInputProps } from 'react-native';
import { color } from '@anvaddya/tokens';
import { AppText } from './AppText';
import { tap } from './tap';

export interface TextFieldProps extends Pick<TextInputProps, 'value' | 'onChangeText' | 'placeholder' | 'autoCapitalize' | 'autoComplete' | 'maxLength' | 'keyboardType'> {
  label: string;
  /** Shown in red under the field. */
  error?: string;
  testID?: string;
}

/** A labelled text box, at least 56 dp tall. */
export function TextField({ label, error, testID, ...input }: TextFieldProps) {
  return (
    <View className="gap-1">
      <AppText weight="medium">{label}</AppText>
      <TextInput
        testID={testID}
        accessibilityLabel={label}
        placeholderTextColor={color.inkMuted}
        style={tap}
        className={`rounded-lg border-2 bg-surface px-4 font-sans text-body text-ink ${error ? 'border-danger' : 'border-border-strong'}`}
        {...input}
      />
      {error ? (
        <AppText variant="caption" tone="danger">
          {error}
        </AppText>
      ) : null}
    </View>
  );
}
