// src/components/GaussianBlurredText.js - True Gaussian Blurred Text Silhouette (Theme-aware Light & Dark)
import React from 'react';
import { View, Image, StyleSheet } from 'react-native';
import { useTheme } from '../context/ThemeContext';
import { useNav } from '../context/NavigationContext';

// Pre-rendered dark-mode white/gray text blocks (base64 PNG) that undergo hardware Gaussian blur via blurRadius
const TEXT_SILHOUETTE_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAIAAAABACAYAAADDPmHLAAAACXBIWXMAAAsTAAALEwEAmpwYAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAACNSURBVHgB7dAxDQAACMOw/69t4A4O4SChmZ1d3b0H4A/GAAYwBjCAsTs4t3d9fX19fX19fX19fX09Pj7GAAYwBjCAsTs4t3d9fX19fX19fX19fX09Pj7GAAYwBjCAsTs4t3d9fX19fX19fX19fX09Pj7GAAYwBjCAsTs4t3d9fX19fX19fT0+PsYABjAGMICxB7h3F/W/815nAAAAAElFTkSuQmCC';

export default function GaussianBlurredText({
  lines = 1,
  width = 110,
  lineHeight = 12,
  color,
  accentColor = null,
  style,
}) {
  const { getPageTheme } = useTheme();
  const { currentScreen } = useNav();
  const theme = getPageTheme(currentScreen);
  const isLight = Boolean(theme?.isLight);

  const resolvedColor = color || (isLight ? 'rgba(71, 85, 105, 0.52)' : 'rgba(226, 232, 240, 0.85)');
  const containerBg = isLight ? 'rgba(148, 163, 184, 0.22)' : 'rgba(15, 23, 42, 0.72)';
  const rowWidths = lines === 1 ? ['88%'] : ['92%', '68%'];

  return (
    <View style={[styles.container, { width, backgroundColor: containerBg }, style]}>
      {rowWidths.map((w, idx) => (
        <View key={`bline_${idx}`} style={[styles.lineRow, { width: w, height: lineHeight }]}>
          {/* Hardware blurred image layer */}
          <Image
            source={{ uri: TEXT_SILHOUETTE_PNG }}
            blurRadius={16}
            resizeMode="stretch"
            style={[StyleSheet.absoluteFill, isLight && { opacity: 0.2 }]}
          />
          {/* Soft multi-word smudge blobs */}
          <View style={styles.wordSmudgeTrack}>
            <View
              style={[
                styles.smudgeBlob,
                {
                  flex: 2.2,
                  height: lineHeight * 0.65,
                  backgroundColor: idx === 0 && accentColor ? accentColor : resolvedColor,
                },
              ]}
            />
            <View
              style={[
                styles.smudgeBlob,
                {
                  flex: 3.4,
                  height: lineHeight * 0.62,
                  backgroundColor: resolvedColor,
                },
              ]}
            />
            <View
              style={[
                styles.smudgeBlob,
                {
                  flex: 1.8,
                  height: lineHeight * 0.58,
                  backgroundColor: resolvedColor,
                },
              ]}
            />
          </View>
          {/* Outer Gaussian diffuser */}
          <View style={[styles.diffuserLayer, isLight && { backgroundColor: 'rgba(241, 245, 249, 0.35)' }]} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 3,
    paddingHorizontal: 6,
    borderRadius: 8,
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    overflow: 'hidden',
  },
  lineRow: {
    position: 'relative',
    justifyContent: 'center',
    overflow: 'hidden',
    borderRadius: 6,
  },
  wordSmudgeTrack: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    opacity: 0.42,
    paddingHorizontal: 2,
  },
  smudgeBlob: {
    borderRadius: 999,
    shadowColor: '#ffffff',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 8,
    elevation: 4,
  },
  diffuserLayer: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(15, 23, 42, 0.36)',
  },
});
