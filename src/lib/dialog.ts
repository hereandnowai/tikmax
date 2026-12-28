import { Alert, Platform, type AlertButton } from 'react-native';

/**
 * Alert.alert that also works in the browser, where React Native's Alert does nothing.
 * On web: a single button uses window.alert; a cancel + action pair uses window.confirm.
 */
export function showAlert(title: string, message?: string, buttons?: AlertButton[]): void {
  if (Platform.OS !== 'web') {
    Alert.alert(title, message, buttons);
    return;
  }
  const text = message ? `${title}\n\n${message}` : title;
  if (!buttons || buttons.length === 0) {
    window.alert(text);
    return;
  }
  const cancel = buttons.find((b) => b.style === 'cancel');
  const action = buttons.find((b) => b !== cancel) ?? buttons[0];
  if (cancel && action !== cancel) {
    if (window.confirm(text)) action.onPress?.();
    else cancel.onPress?.();
    return;
  }
  window.alert(text);
  action.onPress?.();
}
