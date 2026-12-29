import React, { useMemo } from "react";
import { Image, Platform, View } from "react-native";
import Svg, {
  Circle,
  Ellipse,
  Path,
  Rect,
  G,
  Line,
  Polygon,
  Defs,
  LinearGradient,
  RadialGradient,
  Stop,
  ClipPath,
} from "react-native-svg";
import {
  AvatarConfig,
  DEFAULT_AVATAR_CONFIG,
  Hairstyle,
} from "@/src/utils/avatarOptions";

/* ------------------------------------------------------------------ *
 * Colour helpers — derive 3D matte-clay lighting, subsurface warmth, *
 * and ambient occlusion shadows from any base hex colour.            *
 * ------------------------------------------------------------------ */
function clampByte(n: number) {
  return Math.max(0, Math.min(255, Math.round(n)));
}
function toRGB(hex: string) {
  let h = (hex || "#888888").replace("#", "");
  if (h.length === 3)
    h = h
      .split("")
      .map((c) => c + c)
      .join("");
  const num = parseInt(h, 16);
  if (Number.isNaN(num)) return { r: 136, g: 136, b: 136 };
  return { r: (num >> 16) & 0xff, g: (num >> 8) & 0xff, b: num & 0xff };
}
function toHex(r: number, g: number, b: number) {
  return `#${(
    (1 << 24) +
    (clampByte(r) << 16) +
    (clampByte(g) << 8) +
    clampByte(b)
  )
    .toString(16)
    .slice(1)}`;
}
function mix(hexA: string, hexB: string, weight: number) {
  const a = toRGB(hexA);
  const b = toRGB(hexB);
  const w = Math.max(0, Math.min(1, weight));
  return toHex(
    a.r + (b.r - a.r) * w,
    a.g + (b.g - a.g) * w,
    a.b + (b.b - a.b) * w,
  );
}
function shade(hex: string, percent: number) {
  return mix(hex, percent < 0 ? "#000000" : "#FFFFFF", Math.abs(percent) / 100);
}

let _uid = 0;

/** Renders a user's profile photo if they have one, otherwise their 3D clay character avatar. */
// Browsers use rounded squares; phones keep circles.
const CORNER = Platform.OS === "web" ? 0.28 : 0.5;

export function Avatar({
  profilePicture,
  avatarConfig,
  size = 48,
}: {
  profilePicture?: string | null;
  avatarConfig?: Partial<AvatarConfig> | null;
  size?: number;
}) {
  if (profilePicture) {
    return (
      <Image
        source={{ uri: profilePicture }}
        style={{ width: size, height: size, borderRadius: size * CORNER }}
      />
    );
  }
  return <CharacterAvatar config={avatarConfig} size={size} />;
}

export function CharacterAvatar({
  config,
  size = 48,
}: {
  config?: Partial<AvatarConfig> | null;
  size?: number;
}) {
  const c: AvatarConfig = { ...DEFAULT_AVATAR_CONFIG, ...(config || {}) };
  const uid = useMemo(() => `av3d_${_uid++}`, []);

  const young = c.style === "kid" || c.style === "teen";
  const female = c.style === "female";

  // 3D Studio Palette
  const skin = c.skinTone;
  const skinHi = mix(skin, "#FFF6EE", 0.28);
  const skinWarm = mix(skin, "#B8533E", 0.24);
  const skinShadow = mix(skin, "#4A1E12", 0.34);
  const skinAO = mix(skin, "#1E0A05", 0.56);
  const earInner = mix(skin, "#9E3B2E", 0.42);
  const lipTop = mix(skin, "#9E493E", 0.46);
  const lipBot = mix(skin, "#C46B5E", 0.36);
  const lipLine = mix(skin, "#4A1B14", 0.58);

  const hair = c.hairColor;
  const hairHi = mix(hair, "#FFF2E6", 0.22);
  const hairDark = mix(hair, "#0D0705", 0.48);

  const outfit = c.outfitColor;
  const outfitHi = mix(outfit, "#FFFFFF", 0.18);
  const outfitDark = mix(outfit, "#08090C", 0.42);

  const bgLight = mix(c.backgroundColor, "#FFFFFF", 0.16);
  const bgDark = mix(c.backgroundColor, "#0D1210", 0.22);

  // Sculpted 3D portrait proportions (viewBox 0 0 100 100)
  const cx = 50;
  const headCy = young ? 46.5 : 46;
  const headRx = young ? 24.5 : 23.5;
  const headRy = young ? 26.5 : 28.5;
  const eyeY = headCy - 1.5;
  const eyeDx = young ? 9.2 : 9.6;
  const browY = eyeY - (young ? 7.2 : 7.8);
  const noseY = eyeY + 10.5;
  const mouthY = eyeY + 18.2;

  // Gradient / Clip IDs
  const ids = {
    clip: `${uid}-clip`,
    bg: `${uid}-bg`,
    skin: `${uid}-skin`,
    neck: `${uid}-neck`,
    earL: `${uid}-earL`,
    earR: `${uid}-earR`,
    hair: `${uid}-hair`,
    outfit: `${uid}-outfit`,
    socket: `${uid}-socket`,
    sclera: `${uid}-sclera`,
    iris: `${uid}-iris`,
    lid: `${uid}-lid`,
    nose: `${uid}-nose`,
    cap: `${uid}-cap`,
    capBrim: `${uid}-capBrim`,
    eyeClipL: `${uid}-ecl`,
    eyeClipR: `${uid}-ecr`,
  };

  const g: Hairstyle = c.hairstyle;
  const coveredCrown =
    c.headwear === "cap" ||
    c.headwear === "beanie" ||
    c.headwear === "headwrap";

  /* ----- Back Hair (behind head & ears) ----- */
  const renderBackHair = () => {
    if (g === "afro") {
      return <Circle cx={50} cy={38} r={32} fill={`url(#${ids.hair})`} />;
    }
    if (g === "afroPuffs") {
      return (
        <G fill={`url(#${ids.hair})`}>
          <Circle cx={50} cy={36} r={25} />
          <Circle cx={22} cy={31} r={12.5} />
          <Circle cx={78} cy={31} r={12.5} />
        </G>
      );
    }
    if (g === "long") {
      return (
        <Path
          d="M21 44 C17 72, 22 92, 28 100 L72 100 C78 92, 83 72, 79 44 C78 18, 22 18, 21 44 Z"
          fill={`url(#${ids.hair})`}
        />
      );
    }
    if (g === "bob") {
      return (
        <Path
          d="M22 42 C19 66, 25 76, 33 78 L67 78 C75 76, 81 66, 78 42 C76 18, 24 18, 22 42 Z"
          fill={`url(#${ids.hair})`}
        />
      );
    }
    if (g === "ponytail") {
      return (
        <G>
          <Path
            d="M72 34 C90 42, 89 68, 80 80 C74 84, 70 76, 74 62 C76 52, 71 44, 67 42 Z"
            fill={`url(#${ids.hair})`}
          />
          <Ellipse cx={72} cy={38} rx={3.5} ry={4.5} fill={hairDark} />
        </G>
      );
    }
    if (g === "bun") {
      return (
        <G>
          <Circle cx={50} cy={15} r={11} fill={`url(#${ids.hair})`} />
          <Ellipse
            cx={48}
            cy={12}
            rx={5}
            ry={2.8}
            fill={hairHi}
            opacity={0.35}
          />
        </G>
      );
    }
    if (g === "locs") {
      return (
        <G>
          {[24, 32, 68, 76].map((x, i) => (
            <Rect
              key={`loc-${i}`}
              x={x - 3.2}
              y={38}
              width={6.4}
              height={48 + (i % 2) * 8}
              rx={3.2}
              fill={`url(#${ids.hair})`}
            />
          ))}
        </G>
      );
    }
    if (g === "braids") {
      return (
        <G>
          {[25, 33, 67, 75].map((x, i) => (
            <G key={`br-${i}`}>
              <Rect
                x={x - 2.8}
                y={40}
                width={5.6}
                height={46}
                rx={2.8}
                fill={`url(#${ids.hair})`}
              />
              {[0, 1, 2, 3, 4].map((k) => (
                <Path
                  key={`bk-${i}-${k}`}
                  d={`M${x - 2.6} ${46 + k * 8} L${x + 2.6} ${49 + k * 8}`}
                  stroke={hairDark}
                  strokeWidth={1.1}
                  opacity={0.45}
                />
              ))}
            </G>
          ))}
        </G>
      );
    }
    return null;
  };

  /* ----- Front Hair (crown & hairline) ----- */
  const renderFrontHair = () => {
    if (coveredCrown) return null;

    if (g === "buzzCut") {
      return (
        <Path
          d="M26.5 42 C26.5 22, 37 16, 50 16 C63 16, 73.5 22, 73.5 42 C68 31, 60 28, 50 28 C40 28, 32 31, 26.5 42 Z"
          fill={`url(#${ids.hair})`}
          opacity={0.9}
        />
      );
    }
    if (g === "fade") {
      return (
        <G>
          <Path
            d="M29 36 C30 18, 39 14, 50 14 C61 14, 70 18, 71 36 C65 28, 58 26, 50 26 C42 26, 35 28, 29 36 Z"
            fill={`url(#${ids.hair})`}
          />
          <Path
            d="M37 21 Q50 17 63 21"
            stroke={hairHi}
            strokeWidth={1.8}
            strokeLinecap="round"
            fill="none"
            opacity={0.3}
          />
        </G>
      );
    }
    if (g === "mohawk") {
      return (
        <Path
          d="M42 12 C46 8, 54 8, 58 12 C60 22, 57 34, 54 38 L46 38 C43 34, 40 22, 42 12 Z"
          fill={`url(#${ids.hair})`}
        />
      );
    }
    if (g === "curls") {
      return (
        <G fill={`url(#${ids.hair})`}>
          <Circle cx={32} cy={27} r={7.5} />
          <Circle cx={41} cy={21} r={8.5} />
          <Circle cx={50} cy={19} r={9} />
          <Circle cx={59} cy={21} r={8.5} />
          <Circle cx={68} cy={27} r={7.5} />
          <Circle cx={27} cy={35} r={6} />
          <Circle cx={73} cy={35} r={6} />
        </G>
      );
    }
    if (g === "wavy") {
      return (
        <Path
          d="M25 45 C24 20, 36 14, 50 14 C64 14, 76 20, 75 45 C69 33, 62 36, 56 30 C50 25, 44 34, 36 31 C31 29, 28 36, 25 45 Z"
          fill={`url(#${ids.hair})`}
        />
      );
    }
    if (g === "cornrows") {
      return (
        <G>
          <Path
            d="M26 42 C26 18, 37 14, 50 14 C63 14, 74 18, 74 42 C66 30, 58 27, 50 27 C42 27, 34 30, 26 42 Z"
            fill={`url(#${ids.hair})`}
          />
          {[34, 42, 50, 58, 66].map((x, i) => (
            <Path
              key={`cr-${i}`}
              d={`M${x} 16 Q${x} 24 ${x} 31`}
              stroke={hairDark}
              strokeWidth={1.6}
              opacity={0.55}
              fill="none"
            />
          ))}
        </G>
      );
    }
    if (g === "straight" || g === "long" || g === "bob") {
      return (
        <G>
          <Path
            d="M25 45 C24 18, 36 14, 50 14 C64 14, 76 18, 75 45 C71 30, 62 24, 54 25 C50 32, 46 27, 42 25 C34 26, 29 32, 25 45 Z"
            fill={`url(#${ids.hair})`}
          />
          <Path
            d="M36 20 Q48 16 62 20"
            stroke={hairHi}
            strokeWidth={1.8}
            strokeLinecap="round"
            fill="none"
            opacity={0.32}
          />
        </G>
      );
    }
    // afro, afroPuffs, ponytail, bun, locs, braids
    return (
      <Path
        d="M26 40 C26 19, 37 15, 50 15 C63 15, 74 19, 74 40 C66 29, 58 26, 50 26 C42 26, 34 29, 26 40 Z"
        fill={`url(#${ids.hair})`}
      />
    );
  };

  /* ----- Sculpted 3D Eye ----- */
  const renderEye = (ex: number, isLeft: boolean) => {
    const isCalm = c.expression === "calm";
    const isWinkClosed = c.expression === "wink" && isLeft;

    if (isWinkClosed) {
      return (
        <G>
          <Ellipse
            cx={ex}
            cy={eyeY}
            rx={7.5}
            ry={5}
            fill={`url(#${ids.socket})`}
          />
          <Path
            d={`M${ex - 5.2} ${eyeY + 0.5} Q${ex} ${eyeY + 3.6} ${ex + 5.2} ${eyeY + 0.5}`}
            stroke={skinAO}
            strokeWidth={1.7}
            strokeLinecap="round"
            fill="none"
          />
        </G>
      );
    }

    const clipId = isLeft ? ids.eyeClipL : ids.eyeClipR;
    const rx = young ? 6.0 : 5.7;
    const ry = young ? 4.3 : 3.9;

    return (
      <G>
        {/* Soft 3D orbital socket shadow */}
        <Ellipse
          cx={ex}
          cy={eyeY + 0.6}
          rx={8.4}
          ry={5.8}
          fill={`url(#${ids.socket})`}
        />

        {/* Sclera */}
        <Ellipse
          cx={ex}
          cy={eyeY}
          rx={rx}
          ry={ry}
          fill={`url(#${ids.sclera})`}
        />

        {/* Iris + pupil + studio catchlights clipped to sclera */}
        <G clipPath={`url(#${clipId})`}>
          <Circle cx={ex} cy={eyeY + 0.2} r={3.1} fill="#1B2818" />
          <Circle cx={ex} cy={eyeY + 0.2} r={2.65} fill={`url(#${ids.iris})`} />
          <Circle cx={ex} cy={eyeY + 0.2} r={1.35} fill="#0F1110" />
          {/* Catchlights */}
          <Circle
            cx={ex - 1.0}
            cy={eyeY - 0.8}
            r={0.78}
            fill="#FFFFFF"
            opacity={0.94}
          />
          <Circle
            cx={ex + 1.0}
            cy={eyeY + 1.1}
            r={0.35}
            fill="#FFFFFF"
            opacity={0.55}
          />
          {/* Upper eyelid cast shadow on eyeball */}
          <Rect
            x={ex - 7}
            y={eyeY - 5}
            width={14}
            height={isCalm ? 4.8 : 2.3}
            fill={skinAO}
            opacity={isCalm ? 0.34 : 0.2}
          />
        </G>

        {/* Heavy sculpted upper eyelid for 'calm' (matches reference image) */}
        {isCalm && (
          <G>
            <Path
              d={`M${ex - rx - 0.6} ${eyeY - 0.8} C${ex - 3.5} ${eyeY - 5.2}, ${ex + 3.5} ${eyeY - 5.2}, ${ex + rx + 0.6} ${eyeY - 0.8} C${ex + 3} ${eyeY + 0.1}, ${ex - 3} ${eyeY + 0.1}, ${ex - rx - 0.6} ${eyeY - 0.8} Z`}
              fill={`url(#${ids.lid})`}
            />
            <Path
              d={`M${ex - rx} ${eyeY - 0.7} Q${ex} ${eyeY + 0.2} ${ex + rx} ${eyeY - 0.7}`}
              stroke={skinAO}
              strokeWidth={0.95}
              strokeLinecap="round"
              fill="none"
              opacity={0.75}
            />
          </G>
        )}

        {/* Upper eyelid crease */}
        <Path
          d={`M${ex - rx - 0.4} ${eyeY - (isCalm ? 3.0 : 3.6)} Q${ex} ${eyeY - (isCalm ? 4.9 : 5.4)} ${ex + rx + 0.4} ${eyeY - (isCalm ? 3.0 : 3.6)}`}
          stroke={skinShadow}
          strokeWidth={0.85}
          strokeLinecap="round"
          fill="none"
          opacity={0.6}
        />

        {/* Lower lid soft rim highlight */}
        <Path
          d={`M${ex - rx + 1} ${eyeY + ry + 0.6} Q${ex} ${eyeY + ry + 1.8} ${ex + rx - 1} ${eyeY + ry + 0.6}`}
          stroke={skinHi}
          strokeWidth={0.9}
          strokeLinecap="round"
          fill="none"
          opacity={0.45}
        />

        {female && (
          <Path
            d={`M${isLeft ? ex - rx : ex + rx} ${eyeY - 1.1} l${isLeft ? -1.8 : 1.8} -1.2`}
            stroke={skinAO}
            strokeWidth={1.1}
            strokeLinecap="round"
          />
        )}
      </G>
    );
  };

  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size * CORNER,
        overflow: "hidden",
      }}
    >
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Defs>
          <ClipPath id={ids.clip}>
            <Rect width={100} height={100} rx={100 * CORNER} />
          </ClipPath>

          <ClipPath id={ids.eyeClipL}>
            <Ellipse
              cx={cx - eyeDx}
              cy={eyeY}
              rx={young ? 6.0 : 5.7}
              ry={young ? 4.3 : 3.9}
            />
          </ClipPath>
          <ClipPath id={ids.eyeClipR}>
            <Ellipse
              cx={cx + eyeDx}
              cy={eyeY}
              rx={young ? 6.0 : 5.7}
              ry={young ? 4.3 : 3.9}
            />
          </ClipPath>

          {/* Studio background vignette */}
          <RadialGradient id={ids.bg} cx="50%" cy="38%" r="72%">
            <Stop offset="0%" stopColor={bgLight} />
            <Stop offset="65%" stopColor={c.backgroundColor} />
            <Stop offset="100%" stopColor={bgDark} />
          </RadialGradient>

          {/* 3D Clay Skin */}
          <RadialGradient id={ids.skin} cx="46%" cy="36%" r="68%">
            <Stop offset="0%" stopColor={skinHi} />
            <Stop offset="55%" stopColor={skin} />
            <Stop offset="88%" stopColor={skinWarm} />
            <Stop offset="100%" stopColor={skinShadow} />
          </RadialGradient>

          {/* Neck cylindrical shading */}
          <LinearGradient id={ids.neck} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0%" stopColor={skinShadow} />
            <Stop offset="28%" stopColor={skin} />
            <Stop offset="55%" stopColor={skinHi} />
            <Stop offset="82%" stopColor={skin} />
            <Stop offset="100%" stopColor={skinShadow} />
          </LinearGradient>

          <RadialGradient id={ids.earL} cx="65%" cy="45%" r="65%">
            <Stop offset="0%" stopColor={skin} />
            <Stop offset="100%" stopColor={skinWarm} />
          </RadialGradient>
          <RadialGradient id={ids.earR} cx="35%" cy="45%" r="65%">
            <Stop offset="0%" stopColor={skin} />
            <Stop offset="100%" stopColor={skinWarm} />
          </RadialGradient>

          {/* Orbital eye socket shadow */}
          <RadialGradient id={ids.socket} cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor={skinShadow} stopOpacity="0.48" />
            <Stop offset="65%" stopColor={skinWarm} stopOpacity="0.2" />
            <Stop offset="100%" stopColor={skin} stopOpacity="0" />
          </RadialGradient>

          {/* Shaded 3D eyeball */}
          <RadialGradient id={ids.sclera} cx="48%" cy="42%" r="60%">
            <Stop offset="0%" stopColor="#FFFFFF" />
            <Stop offset="75%" stopColor="#EEF0EE" />
            <Stop offset="100%" stopColor="#C9CEC9" />
          </RadialGradient>

          {/* Hazel/Green-brown studio iris */}
          <RadialGradient id={ids.iris} cx="45%" cy="38%" r="62%">
            <Stop offset="0%" stopColor="#86A876" />
            <Stop offset="60%" stopColor="#56734B" />
            <Stop offset="100%" stopColor="#2A3B24" />
          </RadialGradient>

          {/* Upper eyelid 3D gradient */}
          <LinearGradient id={ids.lid} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0%" stopColor={skinWarm} />
            <Stop offset="60%" stopColor={skin} />
            <Stop offset="100%" stopColor={skinShadow} />
          </LinearGradient>

          {/* Nose tip highlight */}
          <RadialGradient id={ids.nose} cx="46%" cy="35%" r="65%">
            <Stop offset="0%" stopColor={skinHi} />
            <Stop offset="65%" stopColor={skin} />
            <Stop offset="100%" stopColor={skinWarm} />
          </RadialGradient>

          {/* 3D Clay Hair */}
          <LinearGradient id={ids.hair} x1="0.2" y1="0" x2="0.8" y2="1">
            <Stop offset="0%" stopColor={hairHi} />
            <Stop offset="45%" stopColor={hair} />
            <Stop offset="100%" stopColor={hairDark} />
          </LinearGradient>

          {/* 3D Clay Outfit */}
          <LinearGradient id={ids.outfit} x1="0.5" y1="0" x2="0.5" y2="1">
            <Stop offset="0%" stopColor={outfitHi} />
            <Stop offset="45%" stopColor={outfit} />
            <Stop offset="100%" stopColor={outfitDark} />
          </LinearGradient>

          {/* 3D Cap dome + brim */}
          <RadialGradient id={ids.cap} cx="46%" cy="28%" r="72%">
            <Stop offset="0%" stopColor={outfitHi} />
            <Stop offset="58%" stopColor={outfit} />
            <Stop offset="100%" stopColor={outfitDark} />
          </RadialGradient>
          <LinearGradient id={ids.capBrim} x1="0.5" y1="0" x2="0.5" y2="1">
            <Stop offset="0%" stopColor={outfit} />
            <Stop offset="100%" stopColor={outfitDark} />
          </LinearGradient>
        </Defs>

        <G clipPath={`url(#${ids.clip})`}>
          {/* Studio background */}
          <Rect x={0} y={0} width={100} height={100} fill={`url(#${ids.bg})`} />

          {/* Back hair */}
          {renderBackHair()}

          {/* Broad 3D shoulders / outfit */}
          <Path
            d="M4 102 C8 84, 24 78, 50 78 C76 78, 92 84, 96 102 Z"
            fill={`url(#${ids.outfit})`}
          />
          {/* Shoulder top rim highlights */}
          <Path
            d="M12 91 Q28 81 39 81"
            stroke={outfitHi}
            strokeWidth={1.6}
            strokeLinecap="round"
            fill="none"
            opacity={0.45}
          />
          <Path
            d="M88 91 Q72 81 61 81"
            stroke={outfitHi}
            strokeWidth={1.6}
            strokeLinecap="round"
            fill="none"
            opacity={0.45}
          />

          {/* Neck */}
          <Path
            d="M38 66 L38 82 C38 88, 62 88, 62 82 L62 66 Z"
            fill={`url(#${ids.neck})`}
          />
          {/* Deep cast shadow under chin onto neck */}
          <Ellipse
            cx={50}
            cy={72.5}
            rx={12.5}
            ry={6}
            fill={skinAO}
            opacity={0.42}
          />

          {/* Outfit necklines */}
          {c.outfit === "tshirt" && (
            <Path
              d="M36 79 Q50 89 64 79"
              stroke={outfitDark}
              strokeWidth={3.2}
              strokeLinecap="round"
              fill="none"
            />
          )}
          {c.outfit === "hoodie" && (
            <G>
              <Path
                d="M32 80 Q50 92 68 80 Q60 76 50 76 Q40 76 32 80 Z"
                fill={outfitDark}
                opacity={0.8}
              />
              <Line
                x1={44}
                y1={85}
                x2={44}
                y2={98}
                stroke={outfitHi}
                strokeWidth={1.8}
                strokeLinecap="round"
              />
              <Line
                x1={56}
                y1={85}
                x2={56}
                y2={98}
                stroke={outfitHi}
                strokeWidth={1.8}
                strokeLinecap="round"
              />
            </G>
          )}
          {c.outfit === "schoolUniform" && (
            <G>
              <Path
                d="M38 79 L50 90 L62 79 L59 77 L50 84 L41 77 Z"
                fill="#F4F5F7"
              />
              <Path
                d="M47.5 85 L52.5 85 L54 100 L46 100 Z"
                fill={shade(outfit, -42)}
              />
            </G>
          )}
          {c.outfit === "sweater" && (
            <Path
              d="M35 79 Q50 89 65 79 L65 84 Q50 94 35 84 Z"
              fill={outfitDark}
              opacity={0.75}
            />
          )}
          {c.outfit === "kaftan" && (
            <G>
              <Path
                d="M42 79 L50 93 L58 79"
                stroke={outfitHi}
                strokeWidth={2.4}
                fill="none"
              />
              <Line
                x1={50}
                y1={91}
                x2={50}
                y2={100}
                stroke={outfitHi}
                strokeWidth={1.6}
                opacity={0.75}
              />
            </G>
          )}

          {/* Sculpted 3D Ears */}
          <G>
            <Ellipse
              cx={cx - headRx + 0.5}
              cy={headCy + 2}
              rx={4.2}
              ry={6.8}
              fill={`url(#${ids.earL})`}
            />
            <Ellipse
              cx={cx - headRx + 1.2}
              cy={headCy + 2.4}
              rx={2.2}
              ry={4.2}
              fill={earInner}
              opacity={0.65}
            />

            <Ellipse
              cx={cx + headRx - 0.5}
              cy={headCy + 2}
              rx={4.2}
              ry={6.8}
              fill={`url(#${ids.earR})`}
            />
            <Ellipse
              cx={cx + headRx - 1.2}
              cy={headCy + 2.4}
              rx={2.2}
              ry={4.2}
              fill={earInner}
              opacity={0.65}
            />
          </G>

          {c.extra === "earrings" && (
            <G>
              <Circle
                cx={cx - headRx + 0.5}
                cy={headCy + 9.2}
                r={1.8}
                fill="#EBC84B"
              />
              <Circle
                cx={cx + headRx - 0.5}
                cy={headCy + 9.2}
                r={1.8}
                fill="#EBC84B"
              />
            </G>
          )}

          {/* Head / Face 3D Clay Volume */}
          <Ellipse
            cx={cx}
            cy={headCy}
            rx={headRx}
            ry={headRy}
            fill={`url(#${ids.skin})`}
          />

          {/* Soft forehead & cheekbone studio highlights */}
          <Ellipse
            cx={cx}
            cy={headCy - 12}
            rx={11}
            ry={5}
            fill={skinHi}
            opacity={0.28}
          />
          <Ellipse
            cx={cx - 11.5}
            cy={headCy + 6.5}
            rx={5.5}
            ry={3.5}
            fill={skinHi}
            opacity={0.2}
          />
          <Ellipse
            cx={cx + 11.5}
            cy={headCy + 6.5}
            rx={5.5}
            ry={3.5}
            fill={skinHi}
            opacity={0.2}
          />

          {/* Cheek subsurface blush */}
          <Ellipse
            cx={cx - 12}
            cy={headCy + 7.5}
            rx={5.2}
            ry={3.2}
            fill={earInner}
            opacity={female || young ? 0.24 : 0.14}
          />
          <Ellipse
            cx={cx + 12}
            cy={headCy + 7.5}
            rx={5.2}
            ry={3.2}
            fill={earInner}
            opacity={female || young ? 0.24 : 0.14}
          />

          {/* Chin bottom ambient shadow */}
          <Path
            d={`M${cx - 14} ${headCy + headRy - 6} Q${cx} ${headCy + headRy + 2} ${cx + 14} ${headCy + headRy - 6}`}
            stroke={skinShadow}
            strokeWidth={3.2}
            fill="none"
            opacity={0.28}
            strokeLinecap="round"
          />

          {/* Freckles */}
          {c.extra === "freckles" && (
            <G fill={skinShadow} opacity={0.55}>
              {[
                [-10, 5],
                [-7, 7],
                [-5, 4.5],
                [10, 5],
                [7, 7],
                [5, 4.5],
              ].map(([dx, dy], i) => (
                <Circle key={`fr-${i}`} cx={cx + dx} cy={eyeY + dy} r={0.85} />
              ))}
            </G>
          )}

          {/* Sculpted 3D Eyebrows */}
          <G>
            {/* Subtle brow cast shadows */}
            <Path
              d={`M${cx - eyeDx - 5.8} ${browY + 1.2} Q${cx - eyeDx} ${browY - 0.8} ${cx - eyeDx + 5.2} ${browY + 0.8}`}
              stroke={skinShadow}
              strokeWidth={2.6}
              strokeLinecap="round"
              fill="none"
              opacity={0.35}
            />
            <Path
              d={`M${cx + eyeDx - 5.2} ${browY + 0.8} Q${cx + eyeDx} ${browY - 0.8} ${cx + eyeDx + 5.8} ${browY + 1.2}`}
              stroke={skinShadow}
              strokeWidth={2.6}
              strokeLinecap="round"
              fill="none"
              opacity={0.35}
            />
            {/* Brows */}
            <Path
              d={`M${cx - eyeDx - 5.8} ${browY + 0.5} Q${cx - eyeDx} ${browY - 1.5} ${cx - eyeDx + 5.2} ${browY + 0.2}`}
              stroke={`url(#${ids.hair})`}
              strokeWidth={female ? 2.1 : 2.9}
              strokeLinecap="round"
              fill="none"
            />
            <Path
              d={`M${cx + eyeDx - 5.2} ${browY + 0.2} Q${cx + eyeDx} ${browY - 1.5} ${cx + eyeDx + 5.8} ${browY + 0.5}`}
              stroke={`url(#${ids.hair})`}
              strokeWidth={female ? 2.1 : 2.9}
              strokeLinecap="round"
              fill="none"
            />
          </G>

          {/* Sculpted 3D Eyes */}
          {renderEye(cx - eyeDx, true)}
          {renderEye(cx + eyeDx, false)}

          {/* Sculpted 3D Nose */}
          <G>
            {/* Under-nose shadow */}
            <Ellipse
              cx={cx}
              cy={noseY + 1.4}
              rx={4.6}
              ry={2.0}
              fill={skinShadow}
              opacity={0.42}
            />
            {/* Nose bridge highlight */}
            <Path
              d={`M${cx} ${eyeY + 2} L${cx} ${noseY - 1}`}
              stroke={skinHi}
              strokeWidth={2.4}
              strokeLinecap="round"
              opacity={0.45}
            />
            {/* Rounded 3D nose tip */}
            <Ellipse
              cx={cx}
              cy={noseY - 0.3}
              rx={3.8}
              ry={2.8}
              fill={`url(#${ids.nose})`}
            />
            {/* Nostrils */}
            <Ellipse
              cx={cx - 2.2}
              cy={noseY + 1.1}
              rx={1.1}
              ry={0.6}
              fill={skinAO}
              opacity={0.48}
            />
            <Ellipse
              cx={cx + 2.2}
              cy={noseY + 1.1}
              rx={1.1}
              ry={0.6}
              fill={skinAO}
              opacity={0.48}
            />
          </G>

          {/* Sculpted 3D Mouth */}
          {c.expression === "bigGrin" ? (
            <G>
              <Path
                d={`M${cx - 8.2} ${mouthY - 0.5} Q${cx} ${mouthY + 9.2} ${cx + 8.2} ${mouthY - 0.5} Q${cx} ${mouthY + 1.8} ${cx - 8.2} ${mouthY - 0.5} Z`}
                fill="#5E2320"
              />
              <Path
                d={`M${cx - 6.6} ${mouthY + 0.2} Q${cx} ${mouthY + 2.2} ${cx + 6.6} ${mouthY + 0.2} L${cx + 5.8} ${mouthY + 2.4} Q${cx} ${mouthY + 3.8} ${cx - 5.8} ${mouthY + 2.4} Z`}
                fill="#F7F7F7"
              />
              <Path
                d={`M${cx - 5} ${mouthY + 6.8} Q${cx} ${mouthY + 8.6} ${cx + 5} ${mouthY + 6.8}`}
                stroke={skinShadow}
                strokeWidth={1.1}
                fill="none"
                opacity={0.4}
                strokeLinecap="round"
              />
            </G>
          ) : c.expression === "calm" ? (
            <G>
              {/* Soft neutral 3D lips (reference style) */}
              <Path
                d={`M${cx - 5.8} ${mouthY} Q${cx} ${mouthY - 1.2} ${cx + 5.8} ${mouthY} Q${cx} ${mouthY + 0.7} ${cx - 5.8} ${mouthY} Z`}
                fill={lipTop}
              />
              <Path
                d={`M${cx - 5.2} ${mouthY + 0.3} Q${cx} ${mouthY + 2.6} ${cx + 5.2} ${mouthY + 0.3} Q${cx} ${mouthY + 0.9} ${cx - 5.2} ${mouthY + 0.3} Z`}
                fill={lipBot}
              />
              <Path
                d={`M${cx - 5.8} ${mouthY} Q${cx} ${mouthY + 0.6} ${cx + 5.8} ${mouthY}`}
                stroke={lipLine}
                strokeWidth={0.95}
                strokeLinecap="round"
                fill="none"
                opacity={0.75}
              />
            </G>
          ) : (
            <G>
              {/* Warm 3D smile */}
              <Path
                d={`M${cx - 7.2} ${mouthY - 0.4} Q${cx} ${mouthY + 5.2} ${cx + 7.2} ${mouthY - 0.4} Q${cx} ${mouthY + 2.2} ${cx - 7.2} ${mouthY - 0.4} Z`}
                fill={lipBot}
              />
              <Path
                d={`M${cx - 7.2} ${mouthY - 0.4} Q${cx} ${mouthY + 2.6} ${cx + 7.2} ${mouthY - 0.4}`}
                stroke={lipLine}
                strokeWidth={1.1}
                strokeLinecap="round"
                fill="none"
                opacity={0.7}
              />
            </G>
          )}

          {/* Front hair */}
          {renderFrontHair()}

          {/* Glasses */}
          {c.glasses === "round" && (
            <G>
              <Circle
                cx={cx - eyeDx}
                cy={eyeY}
                r={7.2}
                fill="#FFFFFF"
                fillOpacity={0.12}
                stroke="#232326"
                strokeWidth={1.6}
              />
              <Circle
                cx={cx + eyeDx}
                cy={eyeY}
                r={7.2}
                fill="#FFFFFF"
                fillOpacity={0.12}
                stroke="#232326"
                strokeWidth={1.6}
              />
              <Path
                d={`M${cx - eyeDx + 7.2} ${eyeY - 0.5} Q${cx} ${eyeY - 2.2} ${cx + eyeDx - 7.2} ${eyeY - 0.5}`}
                stroke="#232326"
                strokeWidth={1.6}
                fill="none"
              />
            </G>
          )}
          {c.glasses === "square" && (
            <G>
              <Rect
                x={cx - eyeDx - 7.5}
                y={eyeY - 5.4}
                width={15}
                height={10.8}
                rx={2.4}
                fill="#FFFFFF"
                fillOpacity={0.12}
                stroke="#232326"
                strokeWidth={1.6}
              />
              <Rect
                x={cx + eyeDx - 7.5}
                y={eyeY - 5.4}
                width={15}
                height={10.8}
                rx={2.4}
                fill="#FFFFFF"
                fillOpacity={0.12}
                stroke="#232326"
                strokeWidth={1.6}
              />
              <Line
                x1={cx - eyeDx + 7.5}
                y1={eyeY - 0.5}
                x2={cx + eyeDx - 7.5}
                y2={eyeY - 0.5}
                stroke="#232326"
                strokeWidth={1.6}
              />
            </G>
          )}
          {c.glasses === "sunglasses" && (
            <G>
              <Rect
                x={cx - eyeDx - 7.8}
                y={eyeY - 5.4}
                width={15.6}
                height={11}
                rx={3.2}
                fill="#18191C"
                opacity={0.94}
              />
              <Rect
                x={cx + eyeDx - 7.8}
                y={eyeY - 5.4}
                width={15.6}
                height={11}
                rx={3.2}
                fill="#18191C"
                opacity={0.94}
              />
              <Line
                x1={cx - eyeDx + 7.5}
                y1={eyeY - 1}
                x2={cx + eyeDx - 7.5}
                y2={eyeY - 1}
                stroke="#18191C"
                strokeWidth={2.2}
              />
              <Path
                d={`M${cx - eyeDx - 4.5} ${eyeY - 2.5} L${cx - eyeDx - 1} ${eyeY - 2.5}`}
                stroke="#FFFFFF"
                strokeWidth={1.1}
                opacity={0.35}
                strokeLinecap="round"
              />
              <Path
                d={`M${cx + eyeDx - 4.5} ${eyeY - 2.5} L${cx + eyeDx - 1} ${eyeY - 2.5}`}
                stroke="#FFFFFF"
                strokeWidth={1.1}
                opacity={0.35}
                strokeLinecap="round"
              />
            </G>
          )}

          {/* Headwear */}
          {c.headwear === "cap" && (
            <G>
              {/* Deep forehead cast shadow under cap brim (reference signature) */}
              <Path
                d="M25.5 34 C34 25, 66 25, 74.5 34 C66 30, 34 30, 25.5 34 Z"
                fill={skinAO}
                opacity={0.48}
              />
              {/* Top button */}
              <Ellipse cx={50} cy={11.5} rx={2.8} ry={1.4} fill={outfitHi} />
              {/* Cap dome */}
              <Path
                d="M24.5 35 C25 16, 36 11.5, 50 11.5 C64 11.5, 75 16, 75.5 35 C65 26, 35 26, 24.5 35 Z"
                fill={`url(#${ids.cap})`}
              />
              {/* Center seam */}
              <Line
                x1={50}
                y1={12}
                x2={50}
                y2={24}
                stroke={outfitDark}
                strokeWidth={0.9}
                opacity={0.32}
              />
              {/* Front-facing curved 3D brim */}
              <Path
                d="M24 35.5 C32 22.5, 68 22.5, 76 35.5 C76 37.8, 74.5 38.5, 73 37 C64 27, 36 27, 27 37 C25.5 38.5, 24 37.8, 24 35.5 Z"
                fill={`url(#${ids.capBrim})`}
              />
              {/* Brim edge highlight */}
              <Path
                d="M25.5 35.2 C34 24, 66 24, 74.5 35.2"
                stroke={outfitHi}
                strokeWidth={1}
                fill="none"
                opacity={0.55}
              />
            </G>
          )}

          {c.headwear === "beanie" && (
            <G>
              <Path
                d="M25 36 C25 14, 37 10, 50 10 C63 10, 75 14, 75 36 Z"
                fill={`url(#${ids.cap})`}
              />
              <Rect
                x={24}
                y={30}
                width={52}
                height={8}
                rx={4}
                fill={`url(#${ids.capBrim})`}
              />
              {[32, 41, 50, 59, 68].map((x, i) => (
                <Line
                  key={`bn-${i}`}
                  x1={x}
                  y1={15}
                  x2={x}
                  y2={30}
                  stroke={outfitDark}
                  strokeWidth={1.1}
                  opacity={0.28}
                />
              ))}
            </G>
          )}

          {c.headwear === "headband" && (
            <Path
              d="M25 30 Q50 20 75 30 L74 35 Q50 25 26 35 Z"
              fill={`url(#${ids.cap})`}
            />
          )}

          {c.headwear === "headwrap" && (
            <G>
              <Path
                d="M23 36 C23 14, 36 10, 50 10 C64 10, 77 14, 77 36 C65 26, 35 26, 23 36 Z"
                fill={`url(#${ids.cap})`}
              />
              <Path
                d="M27 26 Q50 32 73 26"
                stroke={outfitHi}
                strokeWidth={1.6}
                fill="none"
                opacity={0.45}
              />
              <Circle
                cx={50}
                cy={22}
                r={5.5}
                fill={outfitDark}
                opacity={0.45}
              />
            </G>
          )}

          {c.headwear === "graduationCap" && (
            <G>
              <Path d="M19 22 L50 11 L81 22 L50 33 Z" fill="#232428" />
              <Rect x={31} y={22} width={38} height={6} rx={2} fill="#18191C" />
              <Line
                x1={50}
                y1={18}
                x2={73}
                y2={15}
                stroke="#EBC84B"
                strokeWidth={1.5}
              />
              <Line
                x1={73}
                y1={15}
                x2={73}
                y2={28}
                stroke="#EBC84B"
                strokeWidth={1.5}
              />
              <Circle cx={73} cy={28} r={2} fill="#EBC84B" />
            </G>
          )}

          {/* Fun Extras */}
          {c.extra === "headphones" && (
            <G>
              <Path
                d="M22 47 C22 14, 34 11, 50 11 C66 11, 78 14, 78 47"
                stroke="#242529"
                strokeWidth={4}
                fill="none"
              />
              <Rect
                x={17.5}
                y={40}
                width={7.5}
                height={15}
                rx={3.8}
                fill="#242529"
              />
              <Rect
                x={75}
                y={40}
                width={7.5}
                height={15}
                rx={3.8}
                fill="#242529"
              />
              <Rect
                x={19}
                y={42.5}
                width={2}
                height={10}
                rx={1}
                fill="#50535C"
              />
              <Rect
                x={79}
                y={42.5}
                width={2}
                height={10}
                rx={1}
                fill="#50535C"
              />
            </G>
          )}

          {c.extra === "hairBow" && (
            <G>
              <Path d="M60 20 L67 15 L67 25 Z" fill="#E05A72" />
              <Path d="M74 20 L67 15 L67 25 Z" fill="#E05A72" />
              <Circle cx={67} cy={20} r={2.2} fill="#B83B52" />
            </G>
          )}

          {c.extra === "starClips" && (
            <G fill="#F6C945">
              <Polygon points="33,22 34.4,25.2 37.8,25.2 35.1,27.3 36.1,30.6 33,28.6 29.9,30.6 30.9,27.3 28.2,25.2 31.6,25.2" />
              <Polygon points="42,18 43.1,20.6 45.8,20.6 43.6,22.3 44.4,25 42,23.3 39.6,25 40.4,22.3 38.2,20.6 40.9,20.6" />
            </G>
          )}
        </G>
      </Svg>
    </View>
  );
}
