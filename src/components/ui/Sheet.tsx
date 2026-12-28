import { Ionicons } from '@expo/vector-icons';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FontSize, Fonts, HIT_SLOP, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/constants/useTheme';
import { useT } from '@/i18n/useT';

/**
 * A bottom sheet. Built from `Modal` rather than a gesture library because the
 * app has to run inside Expo Go, where no custom native module is available.
 */
export function Sheet({
  visible,
  title,
  onClose,
  children,
  footer,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const { c } = useTheme();
  const { t } = useT();

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel={t('a11y.close')} />
        <SafeAreaView edges={['bottom']} style={[styles.sheet, { backgroundColor: c.surface }]}>
          <View style={[styles.header, { borderBottomColor: c.rule }]}>
            <Text style={[styles.title, { color: c.ink }]}>{title}</Text>
            <Pressable onPress={onClose} hitSlop={HIT_SLOP} accessibilityLabel={t('a11y.close')}>
              <Ionicons name="close" size={24} color={c.inkMuted} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
          {footer ? <View style={[styles.footer, { borderTopColor: c.rule }]}>{footer}</View> : null}
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(7,16,24,0.45)' },
  sheet: { maxHeight: '88%', borderTopLeftRadius: Radius.xl, borderTopRightRadius: Radius.xl },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: Spacing.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: { fontSize: FontSize.xl, fontFamily: Fonts.display },
  body: { padding: Spacing.lg, gap: Spacing.lg },
  footer: { padding: Spacing.lg, borderTopWidth: StyleSheet.hairlineWidth },
});
