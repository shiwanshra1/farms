import type { WidgetTaskHandlerProps } from 'react-native-android-widget';
import { en } from '@/i18n/en';
import { CropWidget } from './CropWidget';
import { loadIndex, loadWidgetData, saveIndex, step } from './data';

/**
 * Runs in the background when Android asks the widget to draw (added, every 30 min, resized) or a
 * button is tapped. Reads the snapshot Home saved on this phone; ‹ › change the crop shown.
 */
export async function widgetTaskHandler({ widgetAction, clickAction, renderWidget }: WidgetTaskHandlerProps): Promise<void> {
  if (widgetAction === 'WIDGET_DELETED') return;
  const data = await loadWidgetData();
  const count = data?.crops.length ?? 0;
  let index = Math.min(await loadIndex(), Math.max(0, count - 1));
  if (widgetAction === 'WIDGET_CLICK' && (clickAction === 'NEXT' || clickAction === 'PREV')) {
    index = step(index, clickAction === 'NEXT' ? 1 : -1, count);
    await saveIndex(index);
  }
  // Before the app has ever saved a snapshot the language is unknown; English until Home opens.
  renderWidget(<CropWidget data={data} index={index} emptyText={en.widget.empty} />);
}
