// src/components/ModernAlertModal.js - Theme-Integrated Modern Custom Alert Dialog
import React from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useTheme } from '../context/ThemeContext';
import { useNav } from '../context/NavigationContext';
import { useIsDesktop } from '../hooks/useWebLayout';
import { AlertDialog } from '../web/dialogs';

export default function ModernAlertModal({
  visible = false,
  title = '',
  message = '',
  icon = 'information-circle-outline',
  iconColor,
  confirmText = 'OK',
  cancelText = null,
  destructive = false,
  loading = false,
  onConfirm,
  onCancel,
  children = null,
}) {
  const { getPageTheme } = useTheme();
  const { currentScreen } = useNav();
  const theme = getPageTheme(currentScreen);

  const isDesktop = useIsDesktop(); // [web]
  if (!visible) return null;
  if (isDesktop) return <AlertDialog {...{ title, message, icon, confirmText, cancelText, destructive, loading, onConfirm, onCancel, children }} />;

  const resolvedIconColor = iconColor || (theme.isLight ? theme.accentStrong : '#38bdf8');
  const badgeColor = destructive ? (theme.danger || '#f43f5e') : resolvedIconColor;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel || onConfirm}
    >
      <View style={[styles.backdrop, theme.isLight && { backgroundColor: 'rgba(15, 23, 42, 0.45)' }]}>
        <LinearGradient
          colors={theme.isLight ? [theme.modalSurface, theme.modalSurface] : ['#131c36', '#0a0f1f']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[
            styles.card,
            { borderColor: theme.borderStrong || theme.borderTint },
            destructive && { borderColor: theme.danger || 'rgba(244, 63, 94, 0.42)' },
          ]}
        >
          <View
            style={[
              styles.iconCircle,
              {
                backgroundColor: badgeColor + '1F',
                borderColor: badgeColor + '55',
              },
            ]}
          >
            <Ionicons
              name={destructive && icon === 'information-circle-outline' ? 'warning-outline' : icon}
              size={26}
              color={badgeColor}
            />
          </View>

          {!!title && <Text style={[styles.title, { color: theme.textPrimary }]}>{title}</Text>}
          {!!message && <Text style={[styles.message, { color: theme.textSecondary }]}>{message}</Text>}

          {children}

          <View style={styles.actionsRow}>
            {!!cancelText && (
              <TouchableOpacity
                style={[styles.cancelBtn, theme.isLight && { backgroundColor: theme.surfaceTint2, borderColor: theme.borderTint }]}
                onPress={onCancel}
                disabled={loading}
                activeOpacity={0.8}
              >
                <Text style={[styles.cancelText, { color: theme.textSecondary }]}>{cancelText}</Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={[
                styles.confirmBtn,
                destructive
                  ? styles.confirmBtnDestructive
                  : { backgroundColor: theme.isLight ? theme.accent : badgeColor },
                loading && { opacity: 0.7 },
              ]}
              onPress={onConfirm}
              disabled={loading}
              activeOpacity={0.85}
            >
              {loading ? (
                <ActivityIndicator size="small" color={destructive ? '#ffffff' : theme.onAccent} />
              ) : (
                <Text
                  style={[
                    styles.confirmText,
                    { color: destructive ? '#ffffff' : (theme.isLight ? theme.onAccent : (badgeColor === '#34d399' ? '#050811' : '#ffffff')) },
                  ]}
                >
                  {confirmText}
                </Text>
              )}
            </TouchableOpacity>
          </View>
        </LinearGradient>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(3, 6, 17, 0.78)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 24,
    padding: 22,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(96, 165, 250, 0.28)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.5,
    shadowRadius: 20,
    elevation: 10,
  },
  iconCircle: {
    width: 54,
    height: 54,
    borderRadius: 27,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: '#ffffff',
    textAlign: 'center',
    letterSpacing: -0.3,
    marginBottom: 8,
  },
  message: {
    fontSize: 13.5,
    color: '#cbd5e1',
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 18,
  },
  actionsRow: {
    flexDirection: 'row',
    width: '100%',
    gap: 10,
    marginTop: 4,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#cbd5e1',
  },
  confirmBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 14,
    backgroundColor: '#38bdf8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmBtnDestructive: {
    backgroundColor: '#e11d48',
  },
  confirmText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#ffffff',
  },
});
