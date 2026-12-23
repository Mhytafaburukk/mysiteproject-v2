// src/components/TappableText.js - High-Performance Nested Inline Text Spans + Single-Gesture Neon Phrase Selection
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, StyleSheet, Text, View } from 'react-native';
import { useAuth } from '../context/AuthContext';
import { useNav } from '../context/NavigationContext';

function extractCleanWord(token) {
  return String(token || '')
    .replace(/^[^A-Za-zÀ-ÖØ-öø-ÿğşıöüçĞŞİÖÜÇа-яА-ЯёЁ'-]+/, '')
    .replace(/[^A-Za-zÀ-ÖØ-öø-ÿğşıöüçĞŞİÖÜÇа-яА-ЯёЁ'-]+$/, '')
    .trim();
}

function tokenizeLine(line) {
  const tokens = String(line || '').split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
  const items = [];
  let charOffset = 0;
  for (const tok of tokens) {
    if (!tok) continue;
    let mode = 'normal';
    let inner = tok;
    if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
      mode = 'bold';
      inner = tok.slice(2, -2);
    } else if (tok.startsWith('*') && tok.endsWith('*') && tok.length > 2) {
      mode = 'italic';
      inner = tok.slice(1, -1);
    }
    const parts = inner.split(/(\s+)/);
    for (const part of parts) {
      if (!part) continue;
      const startChar = charOffset;
      charOffset += part.length;
      if (/^\s+$/.test(part)) {
        items.push({ type: 'space', text: part, mode, startChar, endChar: charOffset });
      } else {
        items.push({
          type: 'word',
          text: part,
          clean: extractCleanWord(part),
          mode,
          startChar,
          endChar: charOffset,
        });
      }
    }
  }
  return items;
}

function TappableTextInner({
  text,
  baseStyle,
  boldStyle,
  italicStyle,
  onWordPress,
  neonColor = '#38bdf8',
}) {
  const raw = String(text || '');
  const { isPro } = useAuth();
  const { navigate } = useNav();

  // Tokenize once per text change and assign stable global word indices
  const { lines, flatWords } = useMemo(() => {
    const parsedLines = raw.split('\n').map(tokenizeLine);
    const words = [];
    parsedLines.forEach((lineItems, lIdx) => {
      lineItems.forEach((item) => {
        if (item.type === 'word') {
          item.globalIdx = words.length;
          words.push({ ...item, lineIdx: lIdx });
        }
      });
    });
    return { lines: parsedLines, flatWords: words };
  }, [raw]);

  const [dragState, setDragState] = useState(null); // { startIdx, endIdx } | null
  const dragStateRef = useRef(null);
  const isDraggingRef = useRef(false);
  const containerRef = useRef(null);
  const containerPagePosRef = useRef({ x: 0, y: 0 });
  const containerWidthRef = useRef(260);
  const dragStartPageXRef = useRef(null);
  const dragStartPageYRef = useRef(null);
  const paragraphYRef = useRef({}); // lIdx -> y offset inside container
  const nativeLinesRef = useRef({}); // lIdx -> last onTextLayout lines
  const wordBoxesRef = useRef({}); // globalIdx -> { x, y, w, h }
  const neonAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    wordBoxesRef.current = {};
    paragraphYRef.current = {};
    nativeLinesRef.current = {};
  }, [raw]);

  useEffect(() => {
    if (!dragState) {
      neonAnim.setValue(0);
      return undefined;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(neonAnim, { toValue: 1, duration: 480, useNativeDriver: true }),
        Animated.timing(neonAnim, { toValue: 0.45, duration: 480, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [Boolean(dragState)]);

  // Build approximate word hit-boxes from a SINGLE onTextLayout per paragraph (zero per-word Views/onLayout)
  const rebuildParagraphBoxes = useCallback(
    (lIdx) => {
      const nativeLines = nativeLinesRef.current[lIdx];
      if (!Array.isArray(nativeLines) || nativeLines.length === 0) return;
      const lineItems = lines[lIdx];
      if (!lineItems) return;
      const paraOffsetY = paragraphYRef.current[lIdx] || 0;
      const fallbackWidth = Math.max(120, containerWidthRef.current || 260);

      // Map each laid-out visual line to its character span inside the paragraph
      const visualSpans = [];
      let cursor = 0;
      let accY = 0;
      for (let vi = 0; vi < nativeLines.length; vi++) {
        const vl = nativeLines[vi];
        const len = String(vl?.text || '').length;
        const lineH = Math.max(16, Number(vl?.height || 22));
        const rawY = Number(vl?.y);
        const lineY =
          vi > 0 && (!Number.isFinite(rawY) || rawY <= 0)
            ? accY
            : Number.isFinite(rawY)
            ? rawY
            : accY;
        const lineW = Number(vl?.width) > 4 ? Number(vl.width) : fallbackWidth;
        visualSpans.push({
          start: cursor,
          end: cursor + len,
          x: Number(vl?.x || 0),
          y: paraOffsetY + lineY,
          width: lineW,
          height: lineH,
          len: Math.max(1, len),
        });
        cursor += len;
        accY = Math.max(accY + lineH, lineY + lineH);
      }

      for (const item of lineItems) {
        if (item.type !== 'word') continue;
        const midChar = (item.startChar + item.endChar) / 2;
        const span =
          visualSpans.find((s) => midChar >= s.start && midChar <= s.end) ||
          visualSpans[visualSpans.length - 1];
        if (!span) continue;
        const relStart = Math.max(0, item.startChar - span.start) / span.len;
        const relEnd = Math.min(span.len, item.endChar - span.start) / span.len;
        const boxX = span.x + relStart * span.width;
        const boxW = Math.max(12, (relEnd - relStart) * span.width);
        wordBoxesRef.current[item.globalIdx] = {
          x: boxX,
          y: span.y,
          w: boxW,
          h: span.height,
        };
      }
    },
    [lines]
  );

  const handleParagraphTextLayout = useCallback(
    (lIdx, nativeLines) => {
      if (!Array.isArray(nativeLines) || nativeLines.length === 0) return;
      nativeLinesRef.current[lIdx] = nativeLines;
      rebuildParagraphBoxes(lIdx);
    },
    [rebuildParagraphBoxes]
  );

  const findNearestWordIdx = useCallback((localX, localY) => {
    let bestIdx = null;
    let bestDist = Infinity;
    for (const [k, box] of Object.entries(wordBoxesRef.current)) {
      const idx = Number(k);
      if (
        localX >= box.x - 6 &&
        localX <= box.x + box.w + 6 &&
        localY >= box.y - 6 &&
        localY <= box.y + box.h + 6
      ) {
        return idx;
      }
      const cx = box.x + box.w / 2;
      const cy = box.y + box.h / 2;
      const dy = (localY - cy) * 2.4;
      const dx = localX - cx;
      const dist = dx * dx + dy * dy;
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = idx;
      }
    }
    return bestIdx;
  }, []);

  const finishDrag = useCallback(() => {
    const cur = dragStateRef.current;
    isDraggingRef.current = false;
    dragStateRef.current = null;
    setDragState(null);
    if (!cur || !onWordPress) return;
    const minIdx = Math.min(cur.startIdx, cur.endIdx);
    const maxIdx = Math.max(cur.startIdx, cur.endIdx);
    const selected = flatWords
      .slice(minIdx, maxIdx + 1)
      .map((w) => w.clean || w.text)
      .filter(Boolean)
      .join(' ')
      .trim();
    if (selected && selected.length >= 2) {
      onWordPress(selected, raw);
    }
  }, [flatWords, onWordPress, raw]);

  const updateDragAtPagePoint = useCallback(
    (pageX, pageY) => {
      if (!isDraggingRef.current || !dragStateRef.current) return;
      if (dragStartPageXRef.current === null && Number.isFinite(pageX)) {
        dragStartPageXRef.current = pageX;
      }
      if (dragStartPageYRef.current === null && Number.isFinite(pageY)) {
        dragStartPageYRef.current = pageY;
      }
      const localX = pageX - containerPagePosRef.current.x;
      const localY = pageY - containerPagePosRef.current.y;
      let hitIdx = findNearestWordIdx(localX, localY);
      // Fallback if onTextLayout didn't populate wordBoxes on this platform (supports multi-line drag)
      if (hitIdx === null && dragStartPageXRef.current !== null && flatWords.length > 0) {
        const deltaXWords = Math.round((pageX - dragStartPageXRef.current) / 52);
        const deltaLines =
          dragStartPageYRef.current !== null && Number.isFinite(pageY)
            ? Math.round((pageY - dragStartPageYRef.current) / 24)
            : 0;
        const deltaWords = deltaLines * 6 + deltaXWords;
        hitIdx = Math.max(0, Math.min(flatWords.length - 1, dragStateRef.current.startIdx + deltaWords));
      }
      if (hitIdx !== null && hitIdx !== dragStateRef.current.endIdx) {
        const next = { ...dragStateRef.current, endIdx: hitIdx };
        dragStateRef.current = next;
        setDragState(next);
      }
    },
    [findNearestWordIdx, flatWords.length]
  );

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: () => isDraggingRef.current,
        onMoveShouldSetPanResponderCapture: () => isDraggingRef.current,
        onPanResponderTerminationRequest: () => !isDraggingRef.current,
        onShouldBlockNativeResponder: () => true,
        onPanResponderMove: (evt) => {
          const { pageX, pageY } = evt.nativeEvent;
          updateDragAtPagePoint(pageX, pageY);
        },
        onPanResponderRelease: () => {
          dragStartPageXRef.current = null;
          dragStartPageYRef.current = null;
          if (isDraggingRef.current) finishDrag();
        },
        onPanResponderTerminate: () => {
          dragStartPageXRef.current = null;
          dragStartPageYRef.current = null;
          if (isDraggingRef.current) finishDrag();
        },
      }),
    [finishDrag, updateDragAtPagePoint]
  );

  const handleLongPressWord = useCallback(
    (gIdx) => {
      if (!onWordPress) return;
      if (!isPro) {
        navigate('Pro');
        return;
      }
      dragStartPageXRef.current = null;
      dragStartPageYRef.current = null;
      if (containerRef.current?.measureInWindow) {
        containerRef.current.measureInWindow((x, y, w) => {
          containerPagePosRef.current = { x: x || 0, y: y || 0 };
          if (w > 20) containerWidthRef.current = w;
        });
      }
      isDraggingRef.current = true;
      const initial = { startIdx: gIdx, endIdx: gIdx };
      dragStateRef.current = initial;
      setDragState(initial);
    },
    [onWordPress, isPro, navigate]
  );

  // Fast plain-text path when no interaction is requested
  if (!onWordPress) {
    return <Text style={baseStyle}>{raw.replace(/\*\*/g, '')}</Text>;
  }

  const minSel = dragState ? Math.min(dragState.startIdx, dragState.endIdx) : -1;
  const maxSel = dragState ? Math.max(dragState.startIdx, dragState.endIdx) : -1;

  const previewPhrase =
    dragState && minSel >= 0
      ? flatWords
          .slice(minSel, maxSel + 1)
          .map((w) => w.clean || w.text)
          .filter(Boolean)
          .join(' ')
      : '';

  const selectedInlineStyle = {
    backgroundColor: 'rgba(56, 189, 248, 0.28)',
    color: '#ffffff',
    textShadowColor: neonColor,
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 8,
  };

  return (
    <View
      ref={containerRef}
      {...panResponder.panHandlers}
      onLayout={(e) => {
        const w = e.nativeEvent?.layout?.width;
        if (w > 20) containerWidthRef.current = w;
      }}
      onTouchStart={() => {
        if (containerRef.current?.measureInWindow) {
          containerRef.current.measureInWindow((x, y, w) => {
            containerPagePosRef.current = { x: x || 0, y: y || 0 };
            if (w > 20) containerWidthRef.current = w;
          });
        }
      }}
      onTouchMove={(evt) => {
        if (!isDraggingRef.current) return;
        const touch = evt.nativeEvent?.touches?.[0] || evt.nativeEvent;
        if (touch) updateDragAtPagePoint(touch.pageX, touch.pageY);
      }}
      onTouchEnd={() => {
        dragStartPageXRef.current = null;
        dragStartPageYRef.current = null;
        if (isDraggingRef.current) finishDrag();
      }}
      style={styles.wrap}
    >
      {!!previewPhrase && (
        <Animated.View
          style={[
            styles.neonPreviewPill,
            {
              opacity: neonAnim,
              borderColor: neonColor,
              shadowColor: neonColor,
              backgroundColor: 'rgba(15, 23, 42, 0.94)',
            },
          ]}
        >
          <Text style={[styles.neonPreviewText, { color: neonColor }]} numberOfLines={1}>
            ✦ {previewPhrase}
          </Text>
        </Animated.View>
      )}

      {lines.map((lineItems, lIdx) => (
        <Text
          key={`ln_${lIdx}`}
          style={[baseStyle, lIdx < lines.length - 1 && styles.paragraphGap]}
          onLayout={(e) => {
            paragraphYRef.current[lIdx] = e.nativeEvent.layout.y || 0;
            rebuildParagraphBoxes(lIdx);
          }}
          onTextLayout={(e) => handleParagraphTextLayout(lIdx, e.nativeEvent?.lines)}
        >
          {lineItems.map((item, tIdx) => {
            if (item.type === 'space') {
              return item.text;
            }

            const gIdx = item.globalIdx;
            const isSelected = dragState !== null && gIdx >= minSel && gIdx <= maxSel;
            const styleMod =
              item.mode === 'bold'
                ? boldStyle
                : item.mode === 'italic'
                ? italicStyle
                : null;

            return (
              <Text
                key={`wd_${gIdx}_${tIdx}`}
                suppressHighlighting
                style={[styleMod, isSelected && selectedInlineStyle]}
                onPress={() => {
                  if (isDraggingRef.current) return;
                  if (item.clean && item.clean.length >= 2) {
                    onWordPress(item.clean, raw);
                  }
                }}
                onLongPress={() => handleLongPressWord(gIdx)}
              >
                {item.text}
              </Text>
            );
          })}
        </Text>
      ))}
    </View>
  );
}

const TappableText = React.memo(TappableTextInner);
export default TappableText;

const styles = StyleSheet.create({
  wrap: {
    position: 'relative',
  },
  paragraphGap: {
    marginBottom: 2,
  },
  neonPreviewPill: {
    position: 'absolute',
    top: -32,
    left: 0,
    zIndex: 20,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1.5,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.85,
    shadowRadius: 10,
    elevation: 8,
  },
  neonPreviewText: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
});
