import type {
  ActivityLevel,
  Allergy,
  DietPreference,
  Equipment,
  ExperienceLevel,
  FitnessGoal,
  InjuryArea,
  Sex,
} from '@fito/shared';
import {
  Armchair,
  Bike,
  Drumstick,
  Dumbbell,
  Egg,
  Flame,
  Footprints,
  Leaf,
  Mountain,
  Repeat,
  Scale,
  Sprout,
  TrendingUp,
  Trophy,
  Vegan,
  Zap,
} from 'lucide-react-native';
import type { IconComponent } from '@/ui';

export interface Option<T> {
  value: T;
  label: string;
  description?: string;
  icon?: IconComponent;
}

export const GOALS: Option<FitnessGoal>[] = [
  {
    value: 'build_muscle',
    label: 'Build muscle',
    description: 'Add size with a small calorie surplus.',
    icon: Dumbbell,
  },
  {
    value: 'lose_fat',
    label: 'Lose fat',
    description: 'Get leaner while keeping your strength.',
    icon: Flame,
  },
  {
    value: 'recomp',
    label: 'Body recomposition',
    description: 'Lose fat and gain muscle at the same time.',
    icon: Repeat,
  },
  {
    value: 'maintain',
    label: 'Maintain weight',
    description: 'Stay where you are and train well.',
    icon: Scale,
  },
  {
    value: 'strength',
    label: 'Improve strength',
    description: 'Lift heavier on the big compound lifts.',
    icon: Trophy,
  },
];

export const EXPERIENCE: Option<ExperienceLevel>[] = [
  {
    value: 'beginner',
    label: 'Beginner',
    description: 'New to structured training, or back after a long break.',
    icon: Sprout,
  },
  {
    value: 'intermediate',
    label: 'Intermediate',
    description: 'Training consistently for 1–3 years.',
    icon: TrendingUp,
  },
  {
    value: 'advanced',
    label: 'Advanced',
    description: '3+ years of serious, programmed training.',
    icon: Zap,
  },
];

/** Standard activity multipliers (Mifflin–St Jeor TDEE), described in everyday terms. */
export const ACTIVITY: Option<ActivityLevel>[] = [
  {
    value: 'sedentary',
    label: 'Mostly sitting',
    description: 'Desk job, little walking, no training yet.',
    icon: Armchair,
  },
  {
    value: 'light',
    label: 'Lightly active',
    description: 'On your feet a bit, or training 1–3 days.',
    icon: Footprints,
  },
  {
    value: 'moderate',
    label: 'Moderately active',
    description: 'Training 3–5 days a week.',
    icon: Bike,
  },
  {
    value: 'active',
    label: 'Very active',
    description: 'Hard training 6–7 days, or an active job.',
    icon: Mountain,
  },
  {
    value: 'very_active',
    label: 'Extremely active',
    description: 'Physical job plus hard daily training.',
    icon: Zap,
  },
];

export const SEX: Option<Sex | null>[] = [
  { value: 'female', label: 'Female' },
  { value: 'male', label: 'Male' },
  { value: null, label: 'Prefer not to say' },
];

export const EQUIPMENT: Option<Equipment>[] = [
  { value: 'full_gym', label: 'Full gym' },
  { value: 'barbell', label: 'Barbell' },
  { value: 'dumbbell', label: 'Dumbbells' },
  { value: 'kettlebell', label: 'Kettlebells' },
  { value: 'machine', label: 'Machines' },
  { value: 'cable', label: 'Cables' },
  { value: 'bench', label: 'Bench' },
  { value: 'pull_up_bar', label: 'Pull-up bar' },
  { value: 'resistance_band', label: 'Bands' },
  { value: 'bodyweight', label: 'Bodyweight only' },
];

export const INJURIES: Option<InjuryArea>[] = [
  { value: 'neck', label: 'Neck' },
  { value: 'shoulder', label: 'Shoulder' },
  { value: 'elbow', label: 'Elbow' },
  { value: 'wrist', label: 'Wrist' },
  { value: 'upper_back', label: 'Upper back' },
  { value: 'lower_back', label: 'Lower back' },
  { value: 'hip', label: 'Hip' },
  { value: 'knee', label: 'Knee' },
  { value: 'ankle', label: 'Ankle' },
];

export const DIETS: Option<DietPreference>[] = [
  {
    value: 'non_vegetarian',
    label: 'Non-vegetarian',
    description: 'Meat, fish, eggs and dairy.',
    icon: Drumstick,
  },
  { value: 'eggetarian', label: 'Eggetarian', description: 'Vegetarian, plus eggs.', icon: Egg },
  {
    value: 'vegetarian',
    label: 'Vegetarian',
    description: 'No meat or fish. Dairy is fine.',
    icon: Leaf,
  },
  { value: 'vegan', label: 'Vegan', description: 'Plant-based only.', icon: Vegan },
];

export const ALLERGIES: Option<Allergy>[] = [
  { value: 'peanuts', label: 'Peanuts' },
  { value: 'tree_nuts', label: 'Tree nuts' },
  { value: 'dairy', label: 'Dairy' },
  { value: 'eggs', label: 'Eggs' },
  { value: 'gluten', label: 'Gluten' },
  { value: 'soy', label: 'Soy' },
  { value: 'fish', label: 'Fish' },
  { value: 'shellfish', label: 'Shellfish' },
  { value: 'sesame', label: 'Sesame' },
];

export const labelOf = <T>(options: Option<T>[], value: T | undefined): string =>
  options.find((o) => o.value === value)?.label ?? '';
