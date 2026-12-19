import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { createContext, forwardRef, useContext, useEffect, useState, type ReactNode } from 'react';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputInstance,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ButtonBunny } from '@/components/bunny-hop';
import { BackIcon } from '@/components/icons';
import { HT } from '@/constants/theme';
import { useLayout } from '@/hooks/use-layout';
import { formatCents } from '@/lib/money';

// ---------- Text ----------

const variants = StyleSheet.create({
  display: { fontFamily: HT.font.displayBold, fontSize: 30, lineHeight: 36, letterSpacing: -0.6, color: HT.color.ink },
  /** The heavy tab-screen titles: Friends, Activity, Bills, You. */
  hero: { fontFamily: HT.font.displayBlack, fontSize: 36, lineHeight: 42, letterSpacing: -1, color: HT.color.ink },
  title: { fontFamily: HT.font.displayBold, fontSize: 22, lineHeight: 28, letterSpacing: -0.4, color: HT.color.ink },
  heading: { fontFamily: HT.font.displayBold, fontSize: 15.5, lineHeight: 20, color: HT.color.ink },
  body: { fontFamily: HT.font.medium, fontSize: 15, lineHeight: 22, color: HT.color.ink },
  strong: { fontFamily: HT.font.bold, fontSize: 15, lineHeight: 22, color: HT.color.ink },
  muted: { fontFamily: HT.font.medium, fontSize: 13.5, lineHeight: 19, color: HT.color.muted },
  small: { fontFamily: HT.font.semibold, fontSize: 12, lineHeight: 16, color: HT.color.muted },
  label: { fontFamily: HT.font.bold, fontSize: 12.5, lineHeight: 16, color: HT.color.muted },
});

type Variant = keyof typeof variants;

export function T({ v = 'body', style, ...rest }: TextProps & { v?: Variant }) {
  // Colors are read at render (not frozen in the StyleSheet) so dark mode applies.
  const color = v === 'muted' || v === 'small' || v === 'label' ? HT.color.muted : HT.color.ink;
  return <Text maxFontSizeMultiplier={1.6} {...rest} style={[variants[v], { color }, style]} />;
}

/** All money renders in DM Sans with tabular numbers, so digits line up. */
export function Money({ cents, size = 15, color = HT.color.ink, sign, style }: {
  cents: number; size?: number; color?: string; sign?: boolean; style?: StyleProp<TextStyle>;
}) {
  return (
    <Text
      maxFontSizeMultiplier={1.4}
      style={[{ fontFamily: size >= 28 ? HT.font.monoBold : HT.font.mono, fontSize: size, color,
        letterSpacing: size >= 28 ? -size * 0.03 : 0, fontVariant: ['tabular-nums'] }, style]}>
      {formatCents(cents, { sign })}
    </Text>
  );
}

// ---------- Layout ----------

/**
 * The website's top nav, for pages opened from a tab (notifications, a statement,
 * settings…), so they look like the tabs. The root layout provides it while
 * someone is signed in; this file doesn't import it (it uses these components).
 */
export const PageNav = createContext<ReactNode>(null);

/**
 * Safe-area screen with the Gloslate ground. Content is centered and capped so
 * it never stretches edge-to-edge on iPad / tablets / unfolded foldables.
 * On the website at computer width it sits under the same top nav as the tabs
 * (`nav={false}` for sign-in and setup steps).
 */
export function Screen({ children, scroll = true, maxWidth = HT.maxWidth.content, footer, background = HT.color.ground, nav = true }: {
  children: ReactNode; scroll?: boolean; maxWidth?: number; footer?: ReactNode; background?: string; nav?: boolean;
}) {
  const { gutter, desktop } = useLayout();
  const topNav = useContext(PageNav);
  const inner = <View style={{ width: '100%', maxWidth, alignSelf: 'center', paddingHorizontal: gutter, flexGrow: 1 }}>{children}</View>;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: background }} edges={['top', 'left', 'right', 'bottom']}>
      {nav && desktop ? topNav : null}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {scroll ? (
          <ScrollView contentContainerStyle={{ paddingTop: 12, paddingBottom: 32, flexGrow: 1 }} keyboardShouldPersistTaps="handled">
            {inner}
          </ScrollView>
        ) : (
          <View style={{ flex: 1, paddingTop: 12 }}>{inner}</View>
        )}
        {footer ? (
          <View style={{ width: '100%', maxWidth, alignSelf: 'center', paddingHorizontal: gutter, paddingBottom: 12 }}>{footer}</View>
        ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** Faint static amber "fireflies" for night surfaces (decorative; no motion, so nothing to reduce). */
type Firefly = { left: `${number}%`; top: `${number}%`; size: number; period: number; delay: number };
/** Each sparkle breathes on its own clock (periods and delays never line up), so the sky never pulses in unison. */
const FIREFLIES: Firefly[] = [
  { left: '84%', top: '12%', size: 5, period: 4300, delay: 0 },
  { left: '9%', top: '22%', size: 5, period: 5900, delay: 1200 },
  { left: '73%', top: '58%', size: 5, period: 3700, delay: 2500 },
  { left: '18%', top: '74%', size: 5, period: 6700, delay: 600 },
];
/** A fuller sky for whole-screen night pages (the year recap). */
const SKY: Firefly[] = [
  ...FIREFLIES,
  { left: '42%', top: '6%', size: 3, period: 5300, delay: 1900 },
  { left: '61%', top: '31%', size: 4, period: 7300, delay: 300 },
  { left: '31%', top: '44%', size: 3, period: 4700, delay: 3100 },
  { left: '92%', top: '41%', size: 4, period: 6100, delay: 900 },
  { left: '4%', top: '52%', size: 3, period: 5600, delay: 2200 },
  { left: '52%', top: '83%', size: 5, period: 4100, delay: 1500 },
  { left: '88%', top: '88%', size: 3, period: 6900, delay: 400 },
  { left: '27%', top: '93%', size: 4, period: 5000, delay: 2800 },
  { left: '67%', top: '9%', size: 3, period: 7900, delay: 3600 },
  { left: '13%', top: '4%', size: 4, period: 6300, delay: 1700 },
];

function Spark({ f }: { f: Firefly }) {
  const reduce = useReducedMotion();
  const glow = useSharedValue(0.5);
  useEffect(() => {
    if (reduce) { glow.value = 0.5; return; }
    glow.value = withDelay(f.delay, withRepeat(withSequence(
      withTiming(0.9, { duration: f.period / 2, easing: Easing.inOut(Easing.sin) }),
      withTiming(0.15, { duration: f.period / 2, easing: Easing.inOut(Easing.sin) }),
    ), -1));
    return () => cancelAnimation(glow);
  }, [reduce, f.delay, f.period, glow]);
  const style = useAnimatedStyle(() => ({ opacity: glow.value, transform: [{ scale: 0.75 + glow.value * 0.45 }] }));
  return (
    <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={[{ position: 'absolute', left: f.left, top: f.top, width: f.size, height: f.size, borderRadius: f.size / 2, backgroundColor: HT.color.glow,
        shadowColor: HT.color.glow, shadowOpacity: 1, shadowRadius: f.size + 1, shadowOffset: { width: 0, height: 0 } }, style]} />
  );
}

function Fireflies({ many }: { many?: boolean }) {
  return <>{(many ? SKY : FIREFLIES).map((f, i) => <Spark key={i} f={f} />)}</>;
}

/**
 * The plum night sky: a diagonal gradient approximating the web's
 * radial-gradient(ellipse at 30% 0%, #4A2C5A, #2A1A33 55%, #140C18). Use it for every
 * dark/hero surface instead of a flat HT.color.darkCard background.
 */
export function NightSurface({ children, style, fireflies }: { children?: ReactNode; style?: StyleProp<ViewStyle>; fireflies?: boolean | 'many' }) {
  const n = HT.color.night;
  return (
    <View style={[{ backgroundColor: n.base, overflow: 'hidden' }, style]}>
      <LinearGradient pointerEvents="none" colors={[n.top, n.base, n.edge]} locations={[0, 0.55, 1]}
        start={{ x: 0.15, y: 0 }} end={{ x: 0.85, y: 1 }} style={StyleSheet.absoluteFill} />
      {fireflies ? <Fireflies many={fireflies === 'many'} /> : null}
      {children}
    </View>
  );
}

export function Card({ children, style, dark, fireflies }: { children: ReactNode; style?: StyleProp<ViewStyle>; dark?: boolean; fireflies?: boolean }) {
  const base = { borderRadius: HT.radius.card, padding: 20 };
  if (dark) return <NightSurface fireflies={fireflies} style={[base, style]}>{children}</NightSurface>;
  return <View style={[{ backgroundColor: HT.color.surface }, base, style]}>{children}</View>;
}

// ---------- Controls ----------

/** onDark = the amber glow action on night surfaces; glass = the secondary action there.
 *  accent = the violet main action (Request, Pay, I paid, Add to the tab), on light or night.
 *  glofly = "Sign in with Glofly" only: Glofly's own purple sky (from its logo), white text. */
type ButtonKind = 'primary' | 'secondary' | 'onDark' | 'glass' | 'link' | 'glofly' | 'accent';

/** Glofly's logo sky (glofly repo site/logo.svg): only for the Glofly sign-in button. */
const GLOFLY_SKY = ['#3D2775', '#241548', '#140C2C'] as const;

export function Button({ title, onPress, kind = 'primary', loading, disabled, icon, style, accessibilityLabel }: {
  title: string; onPress: () => void; kind?: ButtonKind; loading?: boolean; disabled?: boolean;
  icon?: ReactNode; style?: StyleProp<ViewStyle>; accessibilityLabel?: string;
}) {
  const palette = {
    primary: { bg: HT.color.brand, fg: HT.color.onBrand, border: 'transparent' },
    secondary: { bg: HT.color.surface, fg: HT.color.ink, border: HT.color.chipBorder },
    onDark: { bg: HT.color.glow, fg: HT.color.onGlow, border: 'transparent' },
    glass: { bg: HT.color.onDarkButton, fg: HT.color.onDarkText, border: HT.color.onDarkBorder },
    link: { bg: 'transparent', fg: HT.color.brand, border: 'transparent' },
    glofly: { bg: GLOFLY_SKY[0], fg: '#FFFFFF', border: '#4B3487' },
    accent: { bg: HT.color.accentDeep, fg: HT.color.onAccent, border: 'transparent' },
  }[kind];
  const glow = kind === 'onDark'
    ? { shadowColor: HT.color.glow, shadowOpacity: 0.4, shadowRadius: 11, shadowOffset: { width: 0, height: 0 } }
    : kind === 'glofly'
      ? { shadowColor: GLOFLY_SKY[0], shadowOpacity: 0.35, shadowRadius: 9, shadowOffset: { width: 0, height: 6 }, elevation: 4 }
      : kind === 'accent'
        ? { shadowColor: HT.color.accentDeep, shadowOpacity: 0.34, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 5 }
        : null;
  const off = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      disabled={off}
      onPress={() => {
        Haptics.selectionAsync().catch(() => {});
        onPress();
      }}
      style={({ pressed }) => [
        {
          minHeight: kind === 'link' ? HT.minTouch : 54,
          borderRadius: HT.radius.button,
          backgroundColor: palette.bg,
          borderWidth: kind === 'secondary' || kind === 'glass' || kind === 'glofly' ? 1 : 0,
          borderColor: palette.border,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          paddingHorizontal: 18,
          opacity: off ? 0.5 : pressed ? 0.85 : 1,
          transform: [{ scale: pressed && kind !== 'link' ? 0.985 : 1 }],
        },
        glow,
        style,
      ]}>
      {kind === 'glofly' ? (
        <LinearGradient pointerEvents="none" colors={GLOFLY_SKY} locations={[0, 0.6, 1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
          style={[StyleSheet.absoluteFill, { borderRadius: HT.radius.button - 1 }]} />
      ) : kind === 'accent' ? (
        <LinearGradient pointerEvents="none" colors={[HT.color.accent, HT.color.accentDeep]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
          style={[StyleSheet.absoluteFill, { borderRadius: HT.radius.button }]} />
      ) : null}
      {kind === 'accent' && (loading || icon) ? (
        // Above the gradient (web paints the absolute fill over the SVG otherwise).
        <View style={{ zIndex: 1 }}>{loading ? <ButtonBunny color={palette.fg} eye={palette.bg} /> : icon}</View>
      ) : loading ? <ButtonBunny color={palette.fg} eye={palette.bg === 'transparent' ? undefined : palette.bg} /> : icon}
      <Text
        maxFontSizeMultiplier={1.4}
        style={{ fontFamily: HT.font.extrabold, fontSize: 15.5, color: palette.fg,
          textDecorationLine: kind === 'link' ? 'underline' : 'none' }}>
        {title}
      </Text>
    </Pressable>
  );
}

export const Field = forwardRef<TextInputInstance, TextInputProps & { label: string; hint?: string; error?: string | null; hideLabel?: boolean }>(
  function Field({ label, hint, error, hideLabel, style, ...rest }, ref) {
    return (
      <View style={{ gap: 6 }}>
        {hideLabel ? null : <T v="label" nativeID={`${label}-label`}>{label}</T>}
        <TextInput keyboardAppearance={HT.scheme}
          ref={ref}
          accessibilityLabel={label}
          accessibilityLabelledBy={hideLabel ? undefined : `${label}-label`}
          placeholderTextColor={HT.color.faint}
          maxFontSizeMultiplier={1.5}
          {...rest}
          style={[
            {
              // A fixed height (not minHeight): iOS otherwise resizes single-line inputs as you
              // type, because the custom font's placeholder and text metrics differ.
              height: 58, paddingVertical: 0, borderRadius: HT.radius.tile, borderWidth: 1,
              borderColor: error ? HT.color.danger : HT.color.chipBorder, backgroundColor: HT.color.surface,
              paddingHorizontal: 18, fontFamily: HT.font.semibold, fontSize: 17, color: HT.color.ink,
            },
            style,
          ]}
        />
        {error ? <T v="small" style={{ color: HT.color.danger }}>{error}</T> : hint ? <T v="small">{hint}</T> : null}
      </View>
    );
  },
);

export function ErrorNote({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <View accessibilityRole="alert" style={{ backgroundColor: HT.color.dangerTint, borderRadius: 12, padding: 12 }}>
      <T v="strong" style={{ color: HT.color.danger, fontSize: 14 }}>{message}</T>
    </View>
  );
}

/** A person: their profile photo if they added one, otherwise their initial on a color. */
export function Avatar({ name, index = 0, size = 44, photo }: { name: string; index?: number; size?: number; photo?: string | null }) {
  const c = HT.color.avatar[index % HT.color.avatar.length];
  const [broken, setBroken] = useState(false);
  if (photo && !broken) {
    return (
      <Image source={{ uri: photo }} onError={() => setBroken(true)} accessibilityElementsHidden importantForAccessibility="no" contentFit="cover" transition={150}
        style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.bg }} />
    );
  }
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no"
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontFamily: HT.font.displayBold, fontSize: size * 0.36, color: c.fg }}>{(name.trim()[0] ?? '?').toUpperCase()}</Text>
    </View>
  );
}

/** Back and the page's name, the same on every page opened from a tab. */
export function PageHeader({ title, onBack, right }: { title?: string; onBack: () => void; right?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52 }}>
      <IconButton label="Back" onPress={onBack}><BackIcon /></IconButton>
      {title ? <T v="heading" accessibilityRole="header" numberOfLines={1} style={{ fontSize: 18, flex: 1 }}>{title}</T> : <View style={{ flex: 1 }} />}
      {right}
    </View>
  );
}

export function IconButton({ label, onPress, children, night }: { label: string; onPress: () => void; children: ReactNode; night?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 12, backgroundColor: night ? HT.color.onDarkButton : HT.color.surface,
        alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
      {children}
    </Pressable>
  );
}

/** Small step indicator for first-run screens. */
export function Steps({ total, current }: { total: number; current: number }) {
  return (
    <View accessibilityLabel={`Step ${current} of ${total}`} style={{ flexDirection: 'row', gap: 6 }}>
      {Array.from({ length: total }, (_, i) => (
        <View key={i} style={{ height: 4, flex: 1, borderRadius: 2, backgroundColor: i < current ? HT.color.brand : HT.color.segment }} />
      ))}
    </View>
  );
}
