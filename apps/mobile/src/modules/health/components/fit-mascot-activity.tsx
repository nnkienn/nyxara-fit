import { useEffect, useRef, useState } from "react";
import { Animated, Easing, Image, StyleSheet, View } from "react-native";
import { Icon } from "@/components/ui/primitives";
import { fitRepMs, startFitRoutine, type FitTheme, type FitMove } from "@nyxara-fit/shared";
import { useFitAppearance, useThemeStyle } from "@/components/ui/appearance";
import { useReduceMotion } from "@/components/a11y/system";

export const fitMascot = require("../../../../../../packages/shared/assets/fit-mascot.png");

// nnkienn: cùng linh vật và bộ bài tập với web, dùng animation native và dừng khi giảm chuyển động
export function FitMascotActivity({ complete = false, compact = false }: { complete?: boolean; compact?: boolean }) {
  const look = useThemeStyle(createLook);
  const { theme } = useFitAppearance();
  const reduceMotion = useReduceMotion();
  const [move, setMove] = useState<FitMove>("press");
  const [rep] = useState(() => new Animated.Value(0));
  const activity = complete ? "press" : move;

  useEffect(() => {
    if (!reduceMotion && !complete) return startFitRoutine(setMove);
  }, [complete, reduceMotion]);
  useEffect(() => {
    if (reduceMotion || complete) return;
    const motion = Animated.loop(Animated.timing(rep, {
      toValue: 1, duration: fitRepMs[activity], easing: Easing.linear, useNativeDriver: true, isInteraction: false,
    }));
    motion.start();
    return () => { motion.stop(); rep.setValue(0); };
  }, [activity, complete, reduceMotion, rep]);

  const pushup = activity === "pushup";
  const rope = activity === "rope";
  const beat = rep.interpolate({ inputRange: [0, .43, .56, 1], outputRange: [0, 1, 1, 0] });
  const jump = beat.interpolate({ inputRange: [0, 1], outputRange: [0, -19] });
  const bodyLift = beat.interpolate({ inputRange: [0, 1], outputRange: pushup ? [19, 32] : [0, -4] });
  const bodyAngle = beat.interpolate({ inputRange: [0, 1], outputRange: pushup ? ["-66deg", "-77deg"] : ["0deg", "0deg"] });
  return <View style={[look.scene, compact && look.compact]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <View style={[look.figure, compact && look.smallFigure]}>
      <View style={pushup ? look.mat : look.shadow} />
      {rope && <Animated.View style={[look.rope, { transform: [
        { perspective: 210 }, { rotateX: rep.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] }) },
      ] }]} />}
      {([-1, 1] as const).map(side => {
        const left = side === -1;
        if (pushup && !left) return null;
        const lifted = left ? "65deg" : "-65deg";
        const rotate = complete ? lifted : beat.interpolate({
          inputRange: [0, 1], outputRange: pushup ? ["-67deg", "-31deg"] : ["0deg", lifted],
        });
        const armY = beat.interpolate({ inputRange: [0, 1], outputRange: pushup ? [0, 6] : [0, -10] });
        return <Animated.View key={side} style={[look.arm, left ? look.armLeft : look.armRight, pushup && look.pushArm,
          { transform: rope ? [{ translateY: jump }] : [{ translateY: armY }, { rotate }] },
        ]}>
          {rope && <View style={[look.handle, left ? look.handleLeft : look.handleRight]} />}
          {activity === "press" && <View style={[look.dumbbell, left ? look.weightLeft : look.weightRight]}>
            <View style={look.weightPlate} /><View style={look.weightPlate} />
          </View>}
        </Animated.View>;
      })}
      <Animated.Image source={fitMascot} style={[look.art, { transform: [
        { translateY: rope ? jump : bodyLift }, { rotate: bodyAngle }, { scale: pushup ? .83 : 1 },
      ] }]} />
      {complete && <View style={look.badge}><Icon name="check" size={18} color={theme.onBrand} /></View>}
    </View>
  </View>;
}

// nnkienn: giữ bố cục và dùng màu từ cài đặt giao diện
const createLook = (theme: FitTheme) => StyleSheet.create({
  scene: { minHeight: 176, alignItems: "center", justifyContent: "center", backgroundColor: theme.mascotSurface, borderRadius: 21 },
  compact: { width: 164, maxWidth: "100%", minHeight: 0, height: 107, overflow: "hidden", borderRadius: 15 },
  figure: { width: 214, height: 170 },
  smallFigure: { transform: [{ scale: .62 }] },
  art: { position: "absolute", top: 2, left: 36, width: 142, height: 158, resizeMode: "contain" },
  shadow: { position: "absolute", left: 48, right: 48, bottom: 14, height: 12, borderRadius: 36, backgroundColor: theme.mascotInk, opacity: .16 },
  mat: { position: "absolute", left: 16, right: 16, bottom: 9, height: 10, borderRadius: 6, backgroundColor: theme.mascotGlow },
  rope: { position: "absolute", left: 20, right: 20, top: 16, bottom: 12, borderRadius: 86, borderWidth: 3, borderColor: theme.mascotArmShade },
  arm: { position: "absolute", top: 93, width: 58, height: 18, borderRadius: 9, backgroundColor: theme.mascotArmShade },
  armLeft: { left: 17, transformOrigin: "right center" },
  armRight: { right: 17, transformOrigin: "left center" },
  pushArm: { left: 27, top: 110, width: 52 },
  handle: { position: "absolute", top: 3, width: 11, height: 11, borderRadius: 4, backgroundColor: theme.mascotInk },
  handleLeft: { left: 0 },
  handleRight: { right: 0 },
  dumbbell: { position: "absolute", top: 6, width: 37, height: 7, borderRadius: 5, backgroundColor: theme.mascotInk,
    flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  weightLeft: { left: -13 },
  weightRight: { right: -13 },
  weightPlate: { width: 11, height: 25, borderRadius: 5, backgroundColor: theme.mascotInk },
  badge: { position: "absolute", top: 8, right: 8, width: 32, height: 32, alignItems: "center", justifyContent: "center",
    backgroundColor: theme.mascotInk, borderRadius: 16 },
});

// nnkienn: linh vật đứng yên, chỉ nảy một lần khi hoàn tất và cho phép chuyển động
export function FitMascotIdle({ size, celebrate = false }: { size: number; celebrate?: boolean }) {
  const reduce = useReduceMotion();
  const [lift] = useState(() => new Animated.Value(0));
  const played = useRef(false);
  useEffect(() => {
    if (!celebrate || reduce) { lift.setValue(0); return; }
    if (played.current) return;
    const motion = Animated.sequence([
      Animated.timing(lift, { toValue: -8, duration: 150, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.timing(lift, { toValue: 0, duration: 200, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
    ]);
    motion.start(({ finished }) => { if (finished) played.current = true; });
    return () => motion.stop();
  }, [celebrate, lift, reduce]);
  const style = { width: size, height: size * 339 / 384 };
  return celebrate ? <Animated.Image source={fitMascot} accessible={false} style={[style, { transform: [{ translateY: lift }] }]} />
    : <Image source={fitMascot} accessible={false} style={style} />;
}
