/**
 * FITO's curated exercise library (DATABASE_SCHEMA.md §4 `exercises`).
 *
 * It is version-controlled code rather than a seeded collection: the app ships it, so the library
 * and search work offline, and the API validates every exercise id against the same list. Ids are
 * stable slugs; never rename or reuse one, because workout history refers to them.
 */
import type { Equipment } from '../schemas/me';

export const MUSCLE_GROUPS = [
  'chest',
  'back',
  'shoulders',
  'biceps',
  'triceps',
  'forearms',
  'abs',
  'quads',
  'hamstrings',
  'glutes',
  'calves',
] as const;
export type MuscleGroup = (typeof MUSCLE_GROUPS)[number];

export const MUSCLE_LABELS: Record<MuscleGroup, string> = {
  chest: 'Chest',
  back: 'Back',
  shoulders: 'Shoulders',
  biceps: 'Biceps',
  triceps: 'Triceps',
  forearms: 'Forearms',
  abs: 'Abs',
  quads: 'Quads',
  hamstrings: 'Hamstrings',
  glutes: 'Glutes',
  calves: 'Calves',
};

/** What an exercise needs. A subset of the profile's equipment list (no "full_gym"). */
export type ExerciseEquipment = Exclude<Equipment, 'full_gym'>;
export const EXERCISE_EQUIPMENT: readonly ExerciseEquipment[] = [
  'barbell',
  'dumbbell',
  'kettlebell',
  'machine',
  'cable',
  'bench',
  'pull_up_bar',
  'resistance_band',
  'bodyweight',
];

export const EQUIPMENT_LABELS: Record<ExerciseEquipment, string> = {
  barbell: 'Barbell',
  dumbbell: 'Dumbbell',
  kettlebell: 'Kettlebell',
  machine: 'Machine',
  cable: 'Cable',
  bench: 'Bench',
  pull_up_bar: 'Pull-up bar',
  resistance_band: 'Band',
  bodyweight: 'Bodyweight',
};

/**
 * `weight_reps`: load × reps (the load is the weight lifted).
 * `reps`: bodyweight reps; the weight field is optional added load (a vest, a belt).
 */
export type ExerciseTracking = 'weight_reps' | 'reps';

export interface Exercise {
  id: string;
  name: string;
  primary: MuscleGroup;
  secondary: readonly MuscleGroup[];
  equipment: readonly ExerciseEquipment[];
  mechanics: 'compound' | 'isolation';
  tracking: ExerciseTracking;
  instructions: readonly string[];
  /** Other names people search for. */
  aliases?: readonly string[];
}

type Def = Omit<Exercise, 'mechanics' | 'tracking'> & {
  mechanics?: Exercise['mechanics'];
  tracking?: ExerciseTracking;
};

const DEFS: Def[] = [
  // Chest
  {
    id: 'barbell-bench-press',
    name: 'Barbell Bench Press',
    primary: 'chest',
    secondary: ['triceps', 'shoulders'],
    equipment: ['barbell', 'bench'],
    aliases: ['bench', 'flat bench'],
    instructions: [
      'Lie on the bench with your eyes under the bar, feet flat and shoulder blades pulled back.',
      'Grip just wider than shoulder width, unrack and lower the bar to your mid-chest under control.',
      'Press back up until your elbows are straight, keeping your glutes on the bench.',
    ],
  },
  {
    id: 'incline-barbell-bench-press',
    name: 'Incline Barbell Bench Press',
    primary: 'chest',
    secondary: ['shoulders', 'triceps'],
    equipment: ['barbell', 'bench'],
    aliases: ['incline bench'],
    instructions: [
      'Set the bench to 30–45° and lie back with your shoulder blades squeezed together.',
      'Lower the bar to your upper chest, elbows slightly tucked.',
      'Press up and slightly back until your arms are straight.',
    ],
  },
  {
    id: 'dumbbell-bench-press',
    name: 'Dumbbell Bench Press',
    primary: 'chest',
    secondary: ['triceps', 'shoulders'],
    equipment: ['dumbbell', 'bench'],
    aliases: ['db bench'],
    instructions: [
      'Sit with the dumbbells on your thighs, then lie back and bring them to chest level.',
      'Press them up over your chest until your arms are straight.',
      'Lower slowly until you feel a stretch across your chest.',
    ],
  },
  {
    id: 'incline-dumbbell-press',
    name: 'Incline Dumbbell Press',
    primary: 'chest',
    secondary: ['shoulders', 'triceps'],
    equipment: ['dumbbell', 'bench'],
    aliases: ['incline db press'],
    instructions: [
      'Set the bench to 30–45° and start with the dumbbells at upper-chest height.',
      'Press up until the dumbbells nearly touch above your chest.',
      'Lower under control to a deep stretch, elbows about 45° from your body.',
    ],
  },
  {
    id: 'dumbbell-fly',
    name: 'Dumbbell Fly',
    primary: 'chest',
    secondary: ['shoulders'],
    equipment: ['dumbbell', 'bench'],
    mechanics: 'isolation',
    aliases: ['chest fly'],
    instructions: [
      'Lie on a flat bench holding the dumbbells above your chest, palms facing each other.',
      'With a slight bend in your elbows, open your arms in a wide arc until you feel a stretch.',
      'Squeeze your chest to bring the dumbbells back together.',
    ],
  },
  {
    id: 'cable-crossover',
    name: 'Cable Crossover',
    primary: 'chest',
    secondary: ['shoulders'],
    equipment: ['cable'],
    mechanics: 'isolation',
    aliases: ['cable fly'],
    instructions: [
      'Set both pulleys high, take a handle in each hand and step forward into a split stance.',
      'With soft elbows, bring the handles down and together in front of your hips.',
      'Return slowly until your arms are level with your shoulders.',
    ],
  },
  {
    id: 'machine-chest-press',
    name: 'Machine Chest Press',
    primary: 'chest',
    secondary: ['triceps', 'shoulders'],
    equipment: ['machine'],
    instructions: [
      'Adjust the seat so the handles are at mid-chest height.',
      'Press the handles forward until your arms are straight without locking hard.',
      'Return slowly until your hands are just in front of your chest.',
    ],
  },
  {
    id: 'push-up',
    name: 'Push-up',
    primary: 'chest',
    secondary: ['triceps', 'shoulders', 'abs'],
    equipment: ['bodyweight'],
    tracking: 'reps',
    aliases: ['press-up', 'pushup'],
    instructions: [
      'Start in a plank with your hands slightly wider than your shoulders.',
      'Lower your chest to just above the floor, keeping your body in one straight line.',
      'Push the floor away until your arms are straight.',
    ],
  },
  {
    id: 'chest-dip',
    name: 'Chest Dip',
    primary: 'chest',
    secondary: ['triceps', 'shoulders'],
    equipment: ['bodyweight'],
    tracking: 'reps',
    aliases: ['dips'],
    instructions: [
      'Support yourself on parallel bars with straight arms and lean your torso forward.',
      'Lower until your shoulders are just below your elbows.',
      'Press back up to straight arms, keeping the forward lean.',
    ],
  },
  // Back
  {
    id: 'deadlift',
    name: 'Deadlift',
    primary: 'back',
    secondary: ['hamstrings', 'glutes', 'forearms'],
    equipment: ['barbell'],
    aliases: ['conventional deadlift'],
    instructions: [
      'Stand with the bar over mid-foot, hinge down and grip it just outside your legs.',
      'Brace your core, flatten your back and push the floor away to stand up with the bar close.',
      'Lower it by pushing your hips back, then bending your knees once it passes them.',
    ],
  },
  {
    id: 'barbell-row',
    name: 'Barbell Row',
    primary: 'back',
    secondary: ['biceps', 'shoulders'],
    equipment: ['barbell'],
    aliases: ['bent-over row'],
    instructions: [
      'Hinge forward to about 45° with a flat back, holding the bar at arm’s length.',
      'Row the bar to your lower ribs, driving your elbows back.',
      'Lower it under control without letting your torso rise.',
    ],
  },
  {
    id: 'pull-up',
    name: 'Pull-up',
    primary: 'back',
    secondary: ['biceps', 'forearms'],
    equipment: ['pull_up_bar'],
    tracking: 'reps',
    aliases: ['pullup'],
    instructions: [
      'Hang from the bar with an overhand grip slightly wider than your shoulders.',
      'Pull your chest towards the bar, driving your elbows down to your sides.',
      'Lower all the way to straight arms before the next rep.',
    ],
  },
  {
    id: 'chin-up',
    name: 'Chin-up',
    primary: 'back',
    secondary: ['biceps'],
    equipment: ['pull_up_bar'],
    tracking: 'reps',
    aliases: ['chinup'],
    instructions: [
      'Hang from the bar with an underhand grip at shoulder width.',
      'Pull until your chin clears the bar.',
      'Lower slowly to a full hang.',
    ],
  },
  {
    id: 'lat-pulldown',
    name: 'Lat Pulldown',
    primary: 'back',
    secondary: ['biceps'],
    equipment: ['cable', 'machine'],
    aliases: ['pulldown'],
    instructions: [
      'Sit with your thighs under the pads and grip the bar wider than your shoulders.',
      'Pull the bar to your upper chest, leaning back slightly.',
      'Let it rise slowly until your arms are straight.',
    ],
  },
  {
    id: 'seated-cable-row',
    name: 'Seated Cable Row',
    primary: 'back',
    secondary: ['biceps', 'shoulders'],
    equipment: ['cable'],
    aliases: ['cable row'],
    instructions: [
      'Sit tall with your feet on the platform and a slight bend in your knees.',
      'Row the handle to your stomach, squeezing your shoulder blades together.',
      'Reach forward slowly to a full stretch without rounding your back.',
    ],
  },
  {
    id: 'one-arm-dumbbell-row',
    name: 'One-arm Dumbbell Row',
    primary: 'back',
    secondary: ['biceps'],
    equipment: ['dumbbell', 'bench'],
    aliases: ['db row'],
    instructions: [
      'Place one knee and hand on the bench, holding a dumbbell in the other hand.',
      'Row it to your hip, keeping your elbow close to your body.',
      'Lower to a full stretch, then repeat before switching sides.',
    ],
  },
  {
    id: 'chest-supported-row',
    name: 'Chest-supported Row',
    primary: 'back',
    secondary: ['biceps', 'shoulders'],
    equipment: ['machine'],
    aliases: ['t-bar row'],
    instructions: [
      'Lie with your chest on the pad and grip the handles.',
      'Row the handles back, squeezing your shoulder blades together.',
      'Return slowly to straight arms.',
    ],
  },
  {
    id: 'straight-arm-pulldown',
    name: 'Straight-arm Pulldown',
    primary: 'back',
    secondary: ['triceps'],
    equipment: ['cable'],
    mechanics: 'isolation',
    instructions: [
      'Face a high pulley and hold the bar with straight arms at shoulder height.',
      'Sweep the bar down to your thighs, keeping your arms straight.',
      'Let it rise slowly back to shoulder height.',
    ],
  },
  // Shoulders
  {
    id: 'overhead-press',
    name: 'Overhead Press',
    primary: 'shoulders',
    secondary: ['triceps', 'abs'],
    equipment: ['barbell'],
    aliases: ['ohp', 'military press', 'shoulder press'],
    instructions: [
      'Stand with the bar on your front shoulders, grip just outside them.',
      'Brace your core and glutes and press the bar straight up, moving your head out of the way.',
      'Lock out overhead, then lower the bar back to your shoulders.',
    ],
  },
  {
    id: 'dumbbell-shoulder-press',
    name: 'Dumbbell Shoulder Press',
    primary: 'shoulders',
    secondary: ['triceps'],
    equipment: ['dumbbell', 'bench'],
    aliases: ['db shoulder press'],
    instructions: [
      'Sit on an upright bench with the dumbbells at shoulder height.',
      'Press them overhead until your arms are straight.',
      'Lower back to shoulder height under control.',
    ],
  },
  {
    id: 'arnold-press',
    name: 'Arnold Press',
    primary: 'shoulders',
    secondary: ['triceps'],
    equipment: ['dumbbell'],
    instructions: [
      'Hold the dumbbells in front of your shoulders, palms facing you.',
      'Press up while rotating your palms to face forward at the top.',
      'Reverse the rotation as you lower.',
    ],
  },
  {
    id: 'machine-shoulder-press',
    name: 'Machine Shoulder Press',
    primary: 'shoulders',
    secondary: ['triceps'],
    equipment: ['machine'],
    instructions: [
      'Set the seat so the handles start at shoulder height.',
      'Press up until your arms are straight.',
      'Lower slowly to the start.',
    ],
  },
  {
    id: 'lateral-raise',
    name: 'Lateral Raise',
    primary: 'shoulders',
    secondary: [],
    equipment: ['dumbbell'],
    mechanics: 'isolation',
    aliases: ['side raise'],
    instructions: [
      'Stand holding the dumbbells at your sides with a slight bend in your elbows.',
      'Raise them out to the sides until your arms are level with your shoulders.',
      'Lower slowly without swinging.',
    ],
  },
  {
    id: 'cable-lateral-raise',
    name: 'Cable Lateral Raise',
    primary: 'shoulders',
    secondary: [],
    equipment: ['cable'],
    mechanics: 'isolation',
    instructions: [
      'Stand side-on to a low pulley and take the handle in your far hand.',
      'Raise your arm out to the side to shoulder height.',
      'Lower slowly, keeping tension on the cable.',
    ],
  },
  {
    id: 'rear-delt-fly',
    name: 'Rear Delt Fly',
    primary: 'shoulders',
    secondary: ['back'],
    equipment: ['dumbbell'],
    mechanics: 'isolation',
    aliases: ['reverse fly'],
    instructions: [
      'Hinge forward with a flat back, dumbbells hanging under your chest.',
      'Raise them out to the sides, leading with your elbows.',
      'Lower slowly without using momentum.',
    ],
  },
  {
    id: 'face-pull',
    name: 'Face Pull',
    primary: 'shoulders',
    secondary: ['back'],
    equipment: ['cable'],
    mechanics: 'isolation',
    instructions: [
      'Set a rope at upper-chest height and hold it with your thumbs towards you.',
      'Pull the rope towards your face, spreading the ends and rotating your hands back.',
      'Return slowly to straight arms.',
    ],
  },
  // Biceps
  {
    id: 'barbell-curl',
    name: 'Barbell Curl',
    primary: 'biceps',
    secondary: ['forearms'],
    equipment: ['barbell'],
    mechanics: 'isolation',
    instructions: [
      'Stand holding the bar with an underhand grip at shoulder width.',
      'Curl it up, keeping your elbows at your sides.',
      'Lower slowly to straight arms.',
    ],
  },
  {
    id: 'dumbbell-curl',
    name: 'Dumbbell Curl',
    primary: 'biceps',
    secondary: ['forearms'],
    equipment: ['dumbbell'],
    mechanics: 'isolation',
    aliases: ['bicep curl'],
    instructions: [
      'Stand with the dumbbells at your sides, palms facing forward.',
      'Curl them up without moving your elbows forward.',
      'Lower under control to a full stretch.',
    ],
  },
  {
    id: 'hammer-curl',
    name: 'Hammer Curl',
    primary: 'biceps',
    secondary: ['forearms'],
    equipment: ['dumbbell'],
    mechanics: 'isolation',
    instructions: [
      'Hold the dumbbells at your sides with your palms facing each other.',
      'Curl them up, keeping the neutral grip.',
      'Lower slowly.',
    ],
  },
  {
    id: 'incline-dumbbell-curl',
    name: 'Incline Dumbbell Curl',
    primary: 'biceps',
    secondary: [],
    equipment: ['dumbbell', 'bench'],
    mechanics: 'isolation',
    instructions: [
      'Sit back on a bench set to about 45° with your arms hanging straight down.',
      'Curl the dumbbells up without moving your upper arms.',
      'Lower all the way to a full stretch.',
    ],
  },
  {
    id: 'preacher-curl',
    name: 'Preacher Curl',
    primary: 'biceps',
    secondary: [],
    equipment: ['machine'],
    mechanics: 'isolation',
    instructions: [
      'Sit with the backs of your upper arms flat on the pad.',
      'Curl the handles or bar up towards your shoulders.',
      'Lower slowly until your arms are almost straight.',
    ],
  },
  {
    id: 'cable-curl',
    name: 'Cable Curl',
    primary: 'biceps',
    secondary: ['forearms'],
    equipment: ['cable'],
    mechanics: 'isolation',
    instructions: [
      'Face a low pulley holding a straight bar with an underhand grip.',
      'Curl the bar up, keeping your elbows pinned to your sides.',
      'Lower slowly against the cable.',
    ],
  },
  // Triceps
  {
    id: 'close-grip-bench-press',
    name: 'Close-grip Bench Press',
    primary: 'triceps',
    secondary: ['chest', 'shoulders'],
    equipment: ['barbell', 'bench'],
    instructions: [
      'Lie on the bench and grip the bar at shoulder width.',
      'Lower it to your lower chest with your elbows close to your body.',
      'Press up to straight arms.',
    ],
  },
  {
    id: 'skull-crusher',
    name: 'Skull Crusher',
    primary: 'triceps',
    secondary: [],
    equipment: ['barbell', 'bench'],
    mechanics: 'isolation',
    aliases: ['lying triceps extension'],
    instructions: [
      'Lie on the bench holding the bar over your chest with straight arms.',
      'Bend your elbows to lower the bar towards your forehead, upper arms still.',
      'Extend your elbows to press it back up.',
    ],
  },
  {
    id: 'triceps-pushdown',
    name: 'Triceps Pushdown',
    primary: 'triceps',
    secondary: [],
    equipment: ['cable'],
    mechanics: 'isolation',
    aliases: ['tricep pushdown', 'rope pushdown'],
    instructions: [
      'Face a high pulley holding a bar or rope with your elbows at your sides.',
      'Push down until your arms are straight.',
      'Let it rise until your forearms pass parallel, elbows still.',
    ],
  },
  {
    id: 'overhead-triceps-extension',
    name: 'Overhead Triceps Extension',
    primary: 'triceps',
    secondary: [],
    equipment: ['dumbbell'],
    mechanics: 'isolation',
    instructions: [
      'Hold one dumbbell overhead with both hands.',
      'Lower it behind your head by bending your elbows.',
      'Extend your arms to lift it back overhead.',
    ],
  },
  {
    id: 'bench-dip',
    name: 'Bench Dip',
    primary: 'triceps',
    secondary: ['chest', 'shoulders'],
    equipment: ['bench', 'bodyweight'],
    tracking: 'reps',
    instructions: [
      'Sit on the edge of a bench, hands beside your hips, and slide off with straight arms.',
      'Bend your elbows to lower your hips until your upper arms are parallel to the floor.',
      'Press back up to straight arms.',
    ],
  },
  // Forearms
  {
    id: 'wrist-curl',
    name: 'Wrist Curl',
    primary: 'forearms',
    secondary: [],
    equipment: ['dumbbell'],
    mechanics: 'isolation',
    instructions: [
      'Sit with your forearms on your thighs, palms up, holding the dumbbells.',
      'Curl your wrists up as far as they go.',
      'Lower slowly.',
    ],
  },
  {
    id: 'reverse-curl',
    name: 'Reverse Curl',
    primary: 'forearms',
    secondary: ['biceps'],
    equipment: ['barbell'],
    mechanics: 'isolation',
    instructions: [
      'Hold the bar with an overhand grip at shoulder width.',
      'Curl it up, keeping your elbows at your sides.',
      'Lower slowly.',
    ],
  },
  // Abs
  {
    id: 'hanging-leg-raise',
    name: 'Hanging Leg Raise',
    primary: 'abs',
    secondary: [],
    equipment: ['pull_up_bar'],
    mechanics: 'isolation',
    tracking: 'reps',
    instructions: [
      'Hang from the bar with straight arms.',
      'Raise your legs until your thighs pass parallel, curling your pelvis up.',
      'Lower slowly without swinging.',
    ],
  },
  {
    id: 'cable-crunch',
    name: 'Cable Crunch',
    primary: 'abs',
    secondary: [],
    equipment: ['cable'],
    mechanics: 'isolation',
    instructions: [
      'Kneel facing a high pulley, holding the rope beside your head.',
      'Crunch down, bringing your elbows towards your knees.',
      'Rise slowly to the start.',
    ],
  },
  {
    id: 'ab-wheel-rollout',
    name: 'Ab Wheel Rollout',
    primary: 'abs',
    secondary: ['shoulders'],
    equipment: ['bodyweight'],
    mechanics: 'isolation',
    tracking: 'reps',
    instructions: [
      'Kneel holding the wheel under your shoulders.',
      'Roll forward as far as you can without your lower back sagging.',
      'Pull back to the start using your abs.',
    ],
  },
  {
    id: 'crunch',
    name: 'Crunch',
    primary: 'abs',
    secondary: [],
    equipment: ['bodyweight'],
    mechanics: 'isolation',
    tracking: 'reps',
    instructions: [
      'Lie on your back with your knees bent and feet flat.',
      'Curl your shoulders off the floor towards your hips.',
      'Lower slowly.',
    ],
  },
  // Quads
  {
    id: 'back-squat',
    name: 'Back Squat',
    primary: 'quads',
    secondary: ['glutes', 'hamstrings', 'abs'],
    equipment: ['barbell'],
    aliases: ['squat', 'barbell squat'],
    instructions: [
      'Rest the bar on your upper back, feet shoulder-width apart and toes slightly out.',
      'Brace and sit down between your heels until your hips are at least level with your knees.',
      'Drive up through your whole foot, keeping your chest up.',
    ],
  },
  {
    id: 'front-squat',
    name: 'Front Squat',
    primary: 'quads',
    secondary: ['glutes', 'abs'],
    equipment: ['barbell'],
    instructions: [
      'Rest the bar on your front shoulders with your elbows high.',
      'Squat down with an upright torso.',
      'Stand up, keeping your elbows up throughout.',
    ],
  },
  {
    id: 'leg-press',
    name: 'Leg Press',
    primary: 'quads',
    secondary: ['glutes', 'hamstrings'],
    equipment: ['machine'],
    instructions: [
      'Sit with your feet shoulder-width apart in the middle of the platform.',
      'Release the safeties and lower the platform until your knees reach about 90°.',
      'Press back up without locking your knees hard.',
    ],
  },
  {
    id: 'hack-squat',
    name: 'Hack Squat',
    primary: 'quads',
    secondary: ['glutes'],
    equipment: ['machine'],
    instructions: [
      'Stand on the platform with your back against the pad and shoulders under the supports.',
      'Squat down as deep as you can control.',
      'Drive back up through your feet.',
    ],
  },
  {
    id: 'leg-extension',
    name: 'Leg Extension',
    primary: 'quads',
    secondary: [],
    equipment: ['machine'],
    mechanics: 'isolation',
    instructions: [
      'Sit with the pad on your lower shins and your knees in line with the pivot.',
      'Straighten your legs fully.',
      'Lower slowly.',
    ],
  },
  {
    id: 'goblet-squat',
    name: 'Goblet Squat',
    primary: 'quads',
    secondary: ['glutes', 'abs'],
    equipment: ['dumbbell', 'kettlebell'],
    instructions: [
      'Hold a dumbbell or kettlebell against your chest.',
      'Squat down between your knees, elbows inside them.',
      'Stand up tall.',
    ],
  },
  {
    id: 'bulgarian-split-squat',
    name: 'Bulgarian Split Squat',
    primary: 'quads',
    secondary: ['glutes'],
    equipment: ['dumbbell', 'bench'],
    aliases: ['split squat'],
    instructions: [
      'Stand a stride in front of a bench with your back foot on it, dumbbells at your sides.',
      'Lower until your front thigh is about parallel to the floor.',
      'Drive up through your front foot. Finish one side, then switch.',
    ],
  },
  {
    id: 'walking-lunge',
    name: 'Walking Lunge',
    primary: 'quads',
    secondary: ['glutes', 'hamstrings'],
    equipment: ['dumbbell'],
    aliases: ['lunges'],
    instructions: [
      'Hold the dumbbells at your sides and step forward into a lunge.',
      'Lower until your back knee nearly touches the floor.',
      'Push through your front foot and step through into the next lunge.',
    ],
  },
  // Hamstrings
  {
    id: 'romanian-deadlift',
    name: 'Romanian Deadlift',
    primary: 'hamstrings',
    secondary: ['glutes', 'back'],
    equipment: ['barbell'],
    aliases: ['rdl'],
    instructions: [
      'Stand holding the bar at your hips, knees soft.',
      'Push your hips back and slide the bar down your legs until you feel a strong hamstring stretch.',
      'Drive your hips forward to stand up, keeping your back flat.',
    ],
  },
  {
    id: 'lying-leg-curl',
    name: 'Lying Leg Curl',
    primary: 'hamstrings',
    secondary: ['calves'],
    equipment: ['machine'],
    mechanics: 'isolation',
    aliases: ['leg curl'],
    instructions: [
      'Lie face down with the pad just above your heels.',
      'Curl your heels towards your glutes.',
      'Lower slowly to straight legs.',
    ],
  },
  {
    id: 'seated-leg-curl',
    name: 'Seated Leg Curl',
    primary: 'hamstrings',
    secondary: [],
    equipment: ['machine'],
    mechanics: 'isolation',
    instructions: [
      'Sit with the pad behind your lower calves and the thigh pad locked down.',
      'Curl your legs down and back as far as you can.',
      'Return slowly.',
    ],
  },
  {
    id: 'good-morning',
    name: 'Good Morning',
    primary: 'hamstrings',
    secondary: ['glutes', 'back'],
    equipment: ['barbell'],
    instructions: [
      'Rest a light bar on your upper back, knees soft.',
      'Hinge forward at the hips with a flat back until your torso is nearly parallel to the floor.',
      'Drive your hips forward to stand up.',
    ],
  },
  // Glutes
  {
    id: 'hip-thrust',
    name: 'Hip Thrust',
    primary: 'glutes',
    secondary: ['hamstrings'],
    equipment: ['barbell', 'bench'],
    aliases: ['barbell hip thrust'],
    instructions: [
      'Sit with your upper back against a bench and the bar padded across your hips.',
      'Drive through your heels to lift your hips until your body is flat from shoulders to knees.',
      'Squeeze your glutes at the top, then lower.',
    ],
  },
  {
    id: 'glute-bridge',
    name: 'Glute Bridge',
    primary: 'glutes',
    secondary: ['hamstrings'],
    equipment: ['bodyweight'],
    tracking: 'reps',
    instructions: [
      'Lie on your back with your knees bent and feet flat.',
      'Drive your hips up until your body is straight from shoulders to knees.',
      'Lower slowly.',
    ],
  },
  {
    id: 'cable-kickback',
    name: 'Cable Kickback',
    primary: 'glutes',
    secondary: [],
    equipment: ['cable'],
    mechanics: 'isolation',
    instructions: [
      'Attach an ankle strap to a low pulley and face the machine.',
      'Kick your leg straight back, squeezing your glute.',
      'Return slowly. Finish one side, then switch.',
    ],
  },
  {
    id: 'kettlebell-swing',
    name: 'Kettlebell Swing',
    primary: 'glutes',
    secondary: ['hamstrings', 'back'],
    equipment: ['kettlebell'],
    instructions: [
      'Stand with the kettlebell in front of you and hike it back between your legs.',
      'Snap your hips forward to swing it to chest height with straight arms.',
      'Let it fall back between your legs and repeat.',
    ],
  },
  // Calves
  {
    id: 'standing-calf-raise',
    name: 'Standing Calf Raise',
    primary: 'calves',
    secondary: [],
    equipment: ['machine'],
    mechanics: 'isolation',
    aliases: ['calf raise'],
    instructions: [
      'Stand with the balls of your feet on the edge of the platform, shoulders under the pads.',
      'Rise onto your toes as high as you can.',
      'Lower until you feel a deep stretch.',
    ],
  },
  {
    id: 'seated-calf-raise',
    name: 'Seated Calf Raise',
    primary: 'calves',
    secondary: [],
    equipment: ['machine'],
    mechanics: 'isolation',
    instructions: [
      'Sit with the pad on your lower thighs and the balls of your feet on the platform.',
      'Raise your heels as high as you can.',
      'Lower slowly to a full stretch.',
    ],
  },
];

export const EXERCISES: readonly Exercise[] = DEFS.map((d) => ({
  ...d,
  mechanics: d.mechanics ?? 'compound',
  tracking: d.tracking ?? 'weight_reps',
}));

const BY_ID = new Map(EXERCISES.map((e) => [e.id, e]));

export function getExercise(id: string): Exercise | undefined {
  return BY_ID.get(id);
}

export function isExerciseId(id: string): boolean {
  return BY_ID.has(id);
}

export interface ExerciseFilter {
  query?: string;
  muscle?: MuscleGroup | null;
  equipment?: ExerciseEquipment | null;
}

const normalise = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/**
 * Library search: every word of the query must appear in the name, an alias, a muscle or the
 * equipment. Name matches that start with the query come first; then alphabetical.
 */
export function searchExercises(filter: ExerciseFilter = {}): Exercise[] {
  const words = normalise(filter.query ?? '')
    .split(' ')
    .filter(Boolean);
  const q = words.join(' ');
  return EXERCISES.filter((e) => {
    if (filter.muscle && e.primary !== filter.muscle && !e.secondary.includes(filter.muscle))
      return false;
    if (filter.equipment && !e.equipment.includes(filter.equipment)) return false;
    if (words.length === 0) return true;
    const haystack = normalise(
      [
        e.name,
        ...(e.aliases ?? []),
        MUSCLE_LABELS[e.primary],
        ...e.equipment.map((x) => EQUIPMENT_LABELS[x]),
      ].join(' '),
    );
    return words.every((w) => haystack.includes(w));
  }).sort((a, b) => {
    // Primary-muscle matches before secondary ones when filtering by muscle.
    if (filter.muscle) {
      const pa = a.primary === filter.muscle ? 0 : 1;
      const pb = b.primary === filter.muscle ? 0 : 1;
      if (pa !== pb) return pa - pb;
    }
    if (q) {
      const rank = (e: Exercise) => {
        const name = normalise(e.name);
        if (name === q || (e.aliases ?? []).some((x) => normalise(x) === q)) return 0;
        if (name.startsWith(q)) return 1;
        if (name.includes(q)) return 2;
        return 3;
      };
      const diff = rank(a) - rank(b);
      if (diff !== 0) return diff;
    }
    return a.name.localeCompare(b.name);
  });
}
