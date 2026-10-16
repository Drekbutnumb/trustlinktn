/**
 * The bottom bar (the website's AppTabBar, drawing home-desktop `.hm-tabbar`), drawn by the app:
 * Accueil, Vérifier, Réclamer, Communautés, Profil (a guest: Accueil, Vérifier, Communautés). The
 * lit tab has its icon in red and its word in the text colour, the others are muted, as on the
 * website. Réclamer, the main action, is a raised red round button sitting on the bar's top edge,
 * its word under it in line with the others. The words are 11 px on one line and never grow with
 * the phone's text size (the bar's slots are 75 px wide on a 375 px phone). Réclamer hides the bar
 * while it is open (a form: a tap on another tab would lose the work).
 *
 * The raised button's top half reaches above the bar: the bar's box takes that strip too (it lets
 * every other touch through to the screen), so the whole button answers to the finger.
 */
import { BottomTabBarHeightCallbackContext, type BottomTabBarProps } from "expo-router/tabs";
import { useContext, useEffect } from "react";
import { Animated, Pressable, View } from "react-native";

import { Icon, tick, Text, usePressScale } from "@/components/ui";
import { useAppLocale, useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { hidesTabBar, RAISED_TAB, type TabItem } from "../data";

/** The bar's own height (the phone's bottom safe area comes under it). */
export const TAB_BAR_HEIGHT = 60;
/** The raised button's size. */
export const RAISED_SIZE = 56;
/** How far the raised button reaches above the bar: half of it, it sits on the bar's top edge. */
export const TAB_RAISE = RAISED_SIZE / 2;

const BAR_LINE = 1;
const PAD_TOP = 9;
const ICON_BOX = 24;
const LABEL_GAP = 4;
const LABEL_LINE = 14;

type Route = BottomTabBarProps["state"]["routes"][number];

export interface TabBarProps extends BottomTabBarProps {
  /** The tabs of the bar, in order (the audience's: `tabsFor`). */
  tabs: readonly TabItem[];
}

export function TabBar({ state, navigation, insets, tabs }: TabBarProps) {
  const theme = useTheme();
  const tr = useTranslations("shell.tabs");
  const onHeight = useContext(BottomTabBarHeightCallbackContext);
  const hidden = hidesTabBar(state.routes[state.index]?.name);
  // no bar under the open screen: its footer keeps the phone's bottom safe area itself
  useEffect(() => {
    if (hidden) onHeight?.(0);
  }, [hidden, onHeight]);
  if (hidden) return null;

  const focusedKey = state.routes[state.index]?.key;
  const items = tabs.flatMap((tab) => {
    const route = state.routes.find((r) => r.name === tab.id);
    return route ? [{ tab, route }] : [];
  });
  const raisedAt = items.findIndex((x) => x.tab.id === RAISED_TAB);
  const raise = raisedAt >= 0 ? TAB_RAISE : 0;

  const pressOf = (route: Route) => () => {
    const focused = route.key === focusedKey;
    tick();
    const event = navigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
    if (!focused && !event.defaultPrevented) navigation.navigate(route.name, route.params);
  };
  const longPressOf = (route: Route) => () => {
    navigation.emit({ type: "tabLongPress", target: route.key });
  };

  return (
    <View
      accessibilityRole="tablist"
      aria-label={tr("label")}
      // the strip the raised button reaches into, laid over the screen's last pixels
      style={{ marginTop: -raise, pointerEvents: "box-none" }}
    >
      <View
        onLayout={(e) => onHeight?.(e.nativeEvent.layout.height)}
        style={{
          marginTop: raise,
          flexDirection: "row",
          height: TAB_BAR_HEIGHT + insets.bottom,
          paddingBottom: insets.bottom,
          borderTopWidth: BAR_LINE,
          borderTopColor: theme.colors.line,
          backgroundColor: theme.colors.paper,
        }}
      >
        {items.map(({ tab, route }, i) => {
          if (i === raisedAt) return <View key={tab.id} style={{ flex: 1 }} />;
          const on = route.key === focusedKey;
          return (
            <Pressable
              key={tab.id}
              testID={`tab-${tab.id}`}
              accessibilityRole="tab"
              aria-selected={on}
              onPress={pressOf(route)}
              onLongPress={longPressOf(route)}
              // no side padding: "Communautés" takes 74 of the slot's 75 px
              style={{ flex: 1, alignItems: "center", paddingTop: PAD_TOP, gap: LABEL_GAP }}
            >
              <View style={{ height: ICON_BOX, justifyContent: "center" }}>
                <Icon
                  name={tab.icon}
                  size={22}
                  strokeWidth={on ? 2.4 : 2}
                  tone={on ? "red" : "muted"}
                />
              </View>
              <TabLabel text={tr(tab.id)} on={on} />
            </Pressable>
          );
        })}
      </View>
      {raisedAt >= 0 ? (
        <RaisedTab
          id={items[raisedAt]!.tab.id}
          label={tr(items[raisedAt]!.tab.id)}
          on={items[raisedAt]!.route.key === focusedKey}
          at={raisedAt}
          of={items.length}
          onPress={pressOf(items[raisedAt]!.route)}
          onLongPress={longPressOf(items[raisedAt]!.route)}
        />
      ) : null}
    </View>
  );
}

/** A tab's word: 11 px semibold, one line, no tracking, never scaled by the phone's text size. */
function TabLabel({ text, on }: { text: string; on: boolean }) {
  return (
    <Text
      size={11}
      weight={600}
      tone={on ? "text" : "muted"}
      lineHeight={LABEL_LINE}
      align="center"
      numberOfLines={1}
      allowFontScaling={false}
      // a phone narrower than 375 px: the word shrinks a little rather than being cut
      adjustsFontSizeToFit
      minimumFontScale={0.85}
      style={{ letterSpacing: 0 }}
    >
      {text}
    </Text>
  );
}

/**
 * The raised button (Réclamer): a 56 px red round button on the bar's top edge with a white "+",
 * its word under it in line with the other tabs' words. It shrinks a little when pressed (still
 * when the reader asked for less motion). Over its own slot only, so the other tabs keep theirs.
 */
function RaisedTab({
  id,
  label,
  on,
  at,
  of,
  onPress,
  onLongPress,
}: {
  id: string;
  label: string;
  on: boolean;
  at: number;
  of: number;
  onPress: () => void;
  onLongPress: () => void;
}) {
  const theme = useTheme();
  const { rtl } = useAppLocale();
  const press = usePressScale(0.92);
  return (
    <View
      style={{
        position: "absolute",
        top: 0,
        // its slot from the reading direction's start, said in physical sides (the browser build
        // places `start` on the left whatever the direction)
        [rtl ? "right" : "left"]: `${(at / of) * 100}%`,
        width: `${100 / of}%`,
        alignItems: "center",
        pointerEvents: "box-none",
      }}
    >
      <Pressable
        testID={`tab-${id}`}
        accessibilityRole="tab"
        aria-selected={on}
        onPress={onPress}
        onLongPress={onLongPress}
        onPressIn={press.onPressIn}
        onPressOut={press.onPressOut}
        style={{ alignItems: "center", alignSelf: "stretch" }}
      >
        <Animated.View
          style={[
            {
              width: RAISED_SIZE,
              height: RAISED_SIZE,
              borderRadius: RAISED_SIZE / 2,
              backgroundColor: theme.colors.red,
              alignItems: "center",
              justifyContent: "center",
              boxShadow: theme.shadows.chip,
            },
            press.style,
          ]}
        >
          <Icon name="plus" size={26} tone="onRed" strokeWidth={2.6} />
        </Animated.View>
        {/* the word in line with the others: the button's lower half is inside the bar (and
            its 1 px top line) */}
        <View style={{ marginTop: BAR_LINE + PAD_TOP + ICON_BOX + LABEL_GAP - TAB_RAISE }}>
          <TabLabel text={label} on={on} />
        </View>
      </Pressable>
    </View>
  );
}
