// App entry: Expo Router, plus the home-screen widget's background drawer (Android only).
import 'expo-router/entry';
import { registerWidgetTaskHandler } from 'react-native-android-widget';
import { widgetTaskHandler } from './src/features/widget/handler';

registerWidgetTaskHandler(widgetTaskHandler);
