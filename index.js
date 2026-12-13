// Giriş noktası: Expo Router + Android ana ekran widget görevleri
import 'expo-router/entry';
import { registerWidgetTaskHandler } from 'react-native-android-widget';
import { widgetTaskHandler } from './src/widget/task';

registerWidgetTaskHandler(widgetTaskHandler);
