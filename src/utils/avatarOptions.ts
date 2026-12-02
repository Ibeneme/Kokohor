// Mirrors the enum lists in kindred-server's models/kokohor/User.js.

export type AvatarStyle = "male" | "female" | "kid" | "teen";
export type Hairstyle =
  | "afro" | "afroPuffs" | "fade" | "buzzCut" | "braids" | "cornrows" | "locs"
  | "curls" | "wavy" | "straight" | "ponytail" | "bun" | "bob" | "long" | "mohawk";
export type Glasses = "none" | "round" | "square" | "sunglasses";
export type Headwear = "none" | "cap" | "beanie" | "headband" | "headwrap" | "graduationCap";
export type Extra = "none" | "headphones" | "earrings" | "hairBow" | "starClips" | "freckles";
export type Outfit = "tshirt" | "hoodie" | "schoolUniform" | "sweater" | "kaftan";
export type Expression = "smile" | "bigGrin" | "calm" | "wink";

export interface AvatarConfig {
  style: AvatarStyle;
  skinTone: string;
  backgroundColor: string;
  hairstyle: Hairstyle;
  hairColor: string;
  glasses: Glasses;
  headwear: Headwear;
  extra: Extra;
  outfit: Outfit;
  outfitColor: string;
  expression: Expression;
}

export const DEFAULT_AVATAR_CONFIG: AvatarConfig = {
  style: "male",
  skinTone: "#C68642",
  backgroundColor: "#FFE08A",
  hairstyle: "fade",
  hairColor: "#2B2B2B",
  glasses: "none",
  headwear: "none",
  extra: "none",
  outfit: "tshirt",
  outfitColor: "#4A90D9",
  expression: "smile",
};

export const STYLE_OPTIONS: { value: AvatarStyle; label: string }[] = [
  { value: "male", label: "Male" },
  { value: "female", label: "Female" },
  { value: "kid", label: "Kid" },
  { value: "teen", label: "Teen" },
];

export const SKIN_TONES = ["#8D5524", "#C68642", "#E0AC69", "#F1C27D", "#FFDBAC"];
export const BACKGROUND_COLORS = ["#FFE08A", "#A8E6CF", "#FFB3BA", "#BAE1FF", "#D5C6E0", "#FFDAC1"];
export const HAIR_COLORS = ["#2B2B2B", "#4A2E1F", "#7A4A28", "#B08968", "#000000", "#A0522D"];
export const OUTFIT_COLORS = ["#4A90D9", "#E57373", "#81C784", "#FFB74D", "#9575CD", "#4DB6AC"];

export const HAIRSTYLE_OPTIONS: { value: Hairstyle; label: string }[] = [
  { value: "afro", label: "Afro" },
  { value: "afroPuffs", label: "Afro Puffs" },
  { value: "fade", label: "Fade" },
  { value: "buzzCut", label: "Buzz Cut" },
  { value: "braids", label: "Braids" },
  { value: "cornrows", label: "Cornrows" },
  { value: "locs", label: "Locs" },
  { value: "curls", label: "Curls" },
  { value: "wavy", label: "Wavy" },
  { value: "straight", label: "Straight" },
  { value: "ponytail", label: "Ponytail" },
  { value: "bun", label: "Bun" },
  { value: "bob", label: "Bob" },
  { value: "long", label: "Long" },
  { value: "mohawk", label: "Mohawk" },
];

export const GLASSES_OPTIONS: { value: Glasses; label: string }[] = [
  { value: "none", label: "No Glasses" },
  { value: "round", label: "Round" },
  { value: "square", label: "Square" },
  { value: "sunglasses", label: "Sunglasses" },
];

export const HEADWEAR_OPTIONS: { value: Headwear; label: string }[] = [
  { value: "none", label: "None" },
  { value: "cap", label: "Cap" },
  { value: "beanie", label: "Beanie" },
  { value: "headband", label: "Headband" },
  { value: "headwrap", label: "Headwrap" },
  { value: "graduationCap", label: "Graduation Cap" },
];

export const EXTRA_OPTIONS: { value: Extra; label: string }[] = [
  { value: "none", label: "None" },
  { value: "headphones", label: "Headphones" },
  { value: "earrings", label: "Earrings" },
  { value: "hairBow", label: "Hair Bow" },
  { value: "starClips", label: "Star Clips" },
  { value: "freckles", label: "Freckles" },
];

export const OUTFIT_OPTIONS: { value: Outfit; label: string }[] = [
  { value: "tshirt", label: "T-Shirt" },
  { value: "hoodie", label: "Hoodie" },
  { value: "schoolUniform", label: "School Uniform" },
  { value: "sweater", label: "Sweater" },
  { value: "kaftan", label: "Kaftan" },
];

export const EXPRESSION_OPTIONS: { value: Expression; label: string }[] = [
  { value: "smile", label: "Smile" },
  { value: "bigGrin", label: "Big Grin" },
  { value: "calm", label: "Calm" },
  { value: "wink", label: "Wink" },
];
