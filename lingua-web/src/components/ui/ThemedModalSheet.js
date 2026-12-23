import React from 'react';
import { Modal, View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

export default function ThemedModalSheet({
  theme,
  visible,
  onClose,
  title,
  icon,
  animationType = 'slide',
  sheetStyle,
  children,
}) {
  return (
    <Modal visible={Boolean(visible)} transparent animationType={animationType} onRequestClose={onClose}>
      <View style={[styles.backdrop, theme?.isLight && styles.backdropLight]}>
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: theme?.modalSurface || theme?.surfaceSolid,
              borderColor: theme?.borderStrong || theme?.borderTint,
            },
            sheetStyle,
          ]}
        >
          {(title || onClose) && (
            <View style={styles.header}>
              <View style={styles.titleRow}>
                {icon}
                {!!title && (
                  <Text style={[styles.title, { color: theme?.textPrimary }]} numberOfLines={1}>
                    {title}
                  </Text>
                )}
              </View>
              {onClose && (
                <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
                  <Ionicons name="close" size={22} color={theme?.textSecondary} />
                </TouchableOpacity>
              )}
            </View>
          )}
          {children}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.82)',
    justifyContent: 'center',
    padding: 16,
  },
  backdropLight: {
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
  },
  sheet: {
    borderRadius: 22,
    padding: 18,
    borderWidth: 1,
    maxHeight: '90%',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
    gap: 8,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
    flexShrink: 1,
  },
  closeBtn: {
    padding: 4,
  },
});
