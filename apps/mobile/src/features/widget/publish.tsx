import { Platform } from 'react-native';
import { requestWidgetUpdate } from 'react-native-android-widget';
import type { ContentBundle, HomeDoc } from '@anvaddya/shared';
import { CropWidget, WIDGET_NAME } from './CropWidget';
import { clearWidgetData, loadIndex, saveWidgetData } from './data';
import { widgetSnapshot } from './snapshot';

type T = (key: string, vars?: Record<string, string | number>) => string;

/** Save the snapshot and redraw any placed widgets. Never throws: the widget is a nice-to-have. */
export async function publishWidget(home: HomeDoc, bundle: ContentBundle, t: T, chain: readonly string[], today: string): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    const data = widgetSnapshot(home, bundle, t, chain, today, new Date());
    await saveWidgetData(data);
    const index = Math.min(await loadIndex(), Math.max(0, data.crops.length - 1));
    await requestWidgetUpdate({ widgetName: WIDGET_NAME, renderWidget: () => <CropWidget data={data} index={index} emptyText={data.words.empty} /> });
  } catch {
    // No widget placed, or the native module is missing (tests): nothing to do.
  }
}

/** Sign out / erase: forget the snapshot and show the empty widget. */
export async function resetWidget(emptyText: string): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    await clearWidgetData();
    await requestWidgetUpdate({ widgetName: WIDGET_NAME, renderWidget: () => <CropWidget data={null} index={0} emptyText={emptyText} /> });
  } catch {
    // Nothing placed.
  }
}
