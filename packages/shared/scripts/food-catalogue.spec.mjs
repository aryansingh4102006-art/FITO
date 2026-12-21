/**
 * The FITO food catalogue, as a list of USDA FoodData Central records to take values from.
 *
 * Nothing here holds a nutrient value. `build-food-catalogue.mjs` reads kcal, protein, carbs, fat
 * and fibre per 100 g, and every serving's gram weight, straight from the USDA CSV files for the
 * fdcId given, so each number in the app can be traced back to its source record.
 *
 * Datasets (both public domain, U.S. Department of Agriculture, Agricultural Research Service):
 *   sr     - SR Legacy (April 2018): single ingredients, analysed values.
 *   survey - FNDDS 2021-2023 (October 2024): foods as eaten, including mixed dishes. Mixed dishes
 *            are computed from a standard recipe, so they are flagged `approx` ("recipes vary").
 *
 * Entry: [id, name, category, dataset, fdcId, options]
 *   id       stable slug. Never rename or reuse one: diary entries and favourites refer to it.
 *   options.aliases   other names people search with (Hindi and regional spellings).
 *   options.servings  [servingId, text found in the USDA portion label, label shown in the app,
 *                     divisor]. The divisor splits a multi-unit USDA portion ("3 scoop") into one.
 *                     The first is the default serving. Grams are always available as well.
 *   options.approx    true, or a note, when the value is a typical recipe rather than an analysis.
 */

/** @typedef {'indian_meals'|'rice_grains'|'breads'|'dal_legumes'|'fruits'|'vegetables'|'dairy'|'eggs_nonveg'|'snacks'|'nuts_seeds'|'sweets'|'beverages'|'fats_oils'|'protein'} Category */

const RECIPE = 'Typical recipe. Home and restaurant versions vary, especially in oil and ghee.';

// One food per line reads better as a table than as Prettier would wrap it.
// prettier-ignore
export const FOODS = [
  // Indian meals and dishes (FNDDS mixed dishes)
  ['dal', 'Dal (lentil curry)', 'indian_meals', 'survey', 2707427, { aliases: ['daal', 'dahl', 'dhal', 'dal tadka', 'dal fry', 'lentil soup'], servings: [['cup', '1 cup', '1 cup']], approx: RECIPE }],
  ['sambar', 'Sambar', 'indian_meals', 'survey', 2707430, { aliases: ['sambhar', 'saambar'], servings: [['cup', '1 cup', '1 cup']], approx: RECIPE }],
  ['lentil-curry', 'Lentil curry', 'indian_meals', 'survey', 2707431, { aliases: ['masoor curry', 'dal curry'], servings: [['cup', '1 cup', '1 cup']], approx: RECIPE }],
  ['idli', 'Idli', 'indian_meals', 'survey', 2708346, { aliases: ['idly', 'iddli'], servings: [['piece', '1 ', '1 idli']], approx: RECIPE }],
  ['dosa', 'Dosa, plain', 'indian_meals', 'survey', 2708347, { aliases: ['dosai', 'plain dosa', 'sada dosa'], servings: [['medium', 'medium', '1 medium dosa'], ['small', 'small', '1 small dosa'], ['large', 'large', '1 large dosa']], approx: RECIPE }],
  ['masala-dosa', 'Masala dosa', 'indian_meals', 'survey', 2709129, { aliases: ['dosa with filling', 'stuffed dosa', 'aloo dosa'], servings: [['medium', 'medium', '1 medium masala dosa'], ['small', 'small', '1 small masala dosa']], approx: RECIPE }],
  ['upma', 'Upma', 'indian_meals', 'survey', 2709128, { aliases: ['uppuma', 'rava upma', 'sooji upma'], servings: [['cup', 'cup', '1 cup']], approx: RECIPE }],
  ['palak-paneer', 'Palak paneer', 'indian_meals', 'survey', 2709631, { aliases: ['saag paneer', 'spinach paneer'], servings: [['cup', '1 cup', '1 cup']], approx: RECIPE }],
  ['chana-saag', 'Chana saag', 'indian_meals', 'survey', 2709632, { aliases: ['channa saag', 'chole palak', 'chickpea spinach curry'], servings: [['cup', '1 cup', '1 cup']], approx: RECIPE }],
  ['chicken-curry', 'Chicken curry', 'indian_meals', 'survey', 2706437, { aliases: ['murgh curry', 'chicken masala', 'murg curry'], servings: [['cup', '1 cup', '1 cup']], approx: RECIPE }],
  ['chicken-curry-rice', 'Chicken curry with rice', 'indian_meals', 'survey', 2706438, { aliases: ['chicken rice', 'murgh chawal'], servings: [['cup', '1 cup', '1 cup']], approx: RECIPE }],
  ['dal-rice', 'Dal with rice', 'indian_meals', 'survey', 2707432, { aliases: ['dal chawal', 'lentil curry with rice'], servings: [['cup', '1 cup', '1 cup']], approx: RECIPE }],
  ['vegetable-curry', 'Vegetable curry (sabzi)', 'indian_meals', 'survey', 2710067, { aliases: ['sabzi', 'subzi', 'sabji', 'mixed veg', 'veg curry'], servings: [['cup', '1 cup', '1 cup']], approx: RECIPE }],
  ['vegetable-curry-rice', 'Vegetable curry with rice', 'indian_meals', 'survey', 2710068, { aliases: ['sabzi chawal', 'veg curry rice'], servings: [['cup', '1 cup', '1 cup']], approx: RECIPE }],
  ['fish-curry', 'Fish curry', 'indian_meals', 'survey', 2706460, { aliases: ['machli curry', 'macher jhol', 'meen curry'], servings: [['cup', '1 cup', '1 cup']], approx: RECIPE }],
  ['chicken-biryani', 'Chicken biryani', 'indian_meals', 'survey', 2706538, { aliases: ['biriyani', 'briyani', 'murgh biryani'], servings: [['cup', '1 cup', '1 cup']], approx: RECIPE }],
  ['mutton-biryani', 'Mutton biryani', 'indian_meals', 'survey', 2706490, { aliases: ['biriyani', 'gosht biryani', 'meat biryani', 'lamb biryani'], servings: [['cup', '1 cup', '1 cup']], approx: RECIPE }],
  ['veg-biryani', 'Vegetable biryani', 'indian_meals', 'survey', 2708985, { aliases: ['biriyani', 'veg biriyani', 'tahiri'], servings: [['cup', '1 cup', '1 cup']], approx: RECIPE }],
  ['pulao', 'Pulao (rice pilaf)', 'indian_meals', 'survey', 2709077, { aliases: ['pulav', 'pilaf', 'pilau', 'veg pulao'], servings: [['cup', '1 cup', '1 cup']], approx: RECIPE }],

  // Rice and grains
  ['rice-white', 'White rice, cooked', 'rice_grains', 'survey', 2708408, { aliases: ['rice', 'chawal', 'bhaat', 'plain rice', 'steamed rice', 'basmati'], servings: [['cup', 'cup', '1 cup']] }],
  ['rice-brown', 'Brown rice, cooked', 'rice_grains', 'survey', 2708414, { aliases: ['brown chawal'], servings: [['cup', 'cup', '1 cup']] }],
  ['quinoa', 'Quinoa, cooked', 'rice_grains', 'survey', 2708400, { servings: [['cup', 'cup', '1 cup']] }],
  ['millet', 'Millet, cooked', 'rice_grains', 'survey', 2708377, { aliases: ['bajra', 'jowar', 'ragi', 'foxtail millet'], servings: [['cup', 'cup', '1 cup']], approx: 'USDA does not say which millet. Bajra, jowar and ragi differ.' }],
  ['oats-water', 'Oatmeal, made with water', 'rice_grains', 'survey', 2708381, { aliases: ['porridge', 'daliya oats', 'oats'], servings: [['cup', 'cup, cooked', '1 cup']] }],
  ['oats-milk', 'Oatmeal, made with milk', 'rice_grains', 'survey', 2708383, { aliases: ['porridge', 'oats with milk'], servings: [['cup', 'cup', '1 cup']] }],
  ['oats-raw', 'Oats, dry (rolled)', 'rice_grains', 'sr', 169705, { aliases: ['rolled oats', 'jai'], servings: [['cup', 'cup', '1 cup']] }],
  ['pasta', 'Pasta, cooked', 'rice_grains', 'survey', 2708357, { aliases: ['spaghetti', 'macaroni', 'penne', 'noodles'], servings: [['cup', 'cup', '1 cup']] }],
  ['sooji', 'Semolina (sooji), dry', 'rice_grains', 'sr', 168933, { aliases: ['suji', 'rava', 'rawa', 'semolina'], servings: [['cup', 'cup', '1 cup']] }],
  ['corn-flakes', 'Corn flakes', 'rice_grains', 'survey', 2708453, { aliases: ['cornflakes', 'cereal'], servings: [['cup', 'cup', '1 cup']] }],

  // Breads
  ['roti', 'Roti / chapati (whole wheat)', 'breads', 'sr', 174075, { aliases: ['chapati', 'chapathi', 'phulka', 'fulka', 'atta roti'], servings: [['piece', 'piece', '1 roti']] }],
  ['roti-plain', 'Roti (plain flour)', 'breads', 'sr', 171844, { aliases: ['maida roti', 'rumali roti'], servings: [['piece', 'piece', '1 roti']] }],
  ['naan', 'Naan', 'breads', 'survey', 2707613, { aliases: ['nan', 'butter naan', 'tandoori naan'], servings: [['whole', '1 naan', '1 naan'], ['quarter', '1/4 of', '1/4 naan']], approx: RECIPE }],
  ['paratha', 'Paratha', 'breads', 'survey', 2707715, { aliases: ['parantha', 'parotta', 'plain paratha'], servings: [['piece', '1 paratha', '1 paratha']], approx: RECIPE }],
  ['puri', 'Puri', 'breads', 'survey', 2707714, { aliases: ['poori'], servings: [['piece', 'puri', '1 puri']], approx: RECIPE }],
  ['bread-white', 'White bread', 'breads', 'survey', 2707598, { aliases: ['bread', 'sandwich bread', 'pav'], servings: [['slice', 'medium or regular slice', '1 slice']] }],
  ['bread-wheat', 'Whole-wheat bread', 'breads', 'sr', 172688, { aliases: ['brown bread', 'atta bread'], servings: [['slice', 'slice', '1 slice']] }],

  // Dal and legumes (cooked unless noted)
  ['lentils', 'Lentils (masoor), boiled', 'dal_legumes', 'sr', 172421, { aliases: ['masoor', 'masoor dal', 'red lentils'], servings: [['cup', 'cup', '1 cup']] }],
  ['lentils-raw', 'Lentils, dry', 'dal_legumes', 'sr', 172420, { aliases: ['masoor', 'dal dry', 'uncooked dal'], servings: [['cup', 'cup', '1 cup']] }],
  ['moong', 'Moong (mung beans), boiled', 'dal_legumes', 'sr', 174257, { aliases: ['mung', 'moong dal', 'green gram', 'mung dal'], servings: [['cup', 'cup', '1 cup']] }],
  ['moong-sprouts', 'Moong sprouts', 'dal_legumes', 'sr', 169957, { aliases: ['sprouts', 'mung sprouts', 'bean sprouts'], servings: [['cup', 'cup', '1 cup']] }],
  ['toor', 'Toor dal (pigeon peas), boiled', 'dal_legumes', 'sr', 172437, { aliases: ['arhar', 'tuvar', 'toor dal', 'tur dal', 'pigeon peas'], servings: [['cup', 'cup', '1 cup']] }],
  ['urad', 'Urad (black gram), boiled', 'dal_legumes', 'sr', 172427, { aliases: ['urad dal', 'black gram', 'mungo beans', 'maa ki dal'], servings: [['cup', 'cup', '1 cup']] }],
  ['rajma', 'Rajma (kidney beans), boiled', 'dal_legumes', 'sr', 175194, { aliases: ['kidney beans', 'red beans'], servings: [['cup', 'cup', '1 cup']] }],
  ['rajma-curry', 'Rajma, cooked with fat', 'dal_legumes', 'survey', 2707380, { aliases: ['rajma masala', 'kidney bean curry'], servings: [['cup', '1 cup', '1 cup']], approx: RECIPE }],
  ['chickpeas', 'Chickpeas (chana), boiled', 'dal_legumes', 'sr', 173757, { aliases: ['chana', 'chole', 'kabuli chana', 'garbanzo'], servings: [['cup', 'cup', '1 cup']] }],
  ['chole', 'Chole, cooked with fat', 'dal_legumes', 'survey', 2707415, { aliases: ['chana masala', 'chhole', 'chickpea curry'], servings: [['cup', '1 cup', '1 cup']], approx: RECIPE }],
  ['soybeans', 'Soybeans, boiled', 'dal_legumes', 'sr', 174271, { aliases: ['soya', 'soya beans', 'bhatmas'], servings: [['cup', 'cup', '1 cup']] }],
  ['besan', 'Besan (chickpea flour)', 'dal_legumes', 'sr', 174288, { aliases: ['gram flour', 'chickpea flour'], servings: [['cup', 'cup', '1 cup']] }],

  // Fruits (raw)
  ['banana', 'Banana', 'fruits', 'sr', 173944, { aliases: ['kela'], servings: [['medium', 'medium', '1 medium']] }],
  ['apple', 'Apple', 'fruits', 'sr', 171688, { aliases: ['seb', 'saeb'], servings: [['medium', 'medium', '1 medium']] }],
  ['mango', 'Mango', 'fruits', 'sr', 169910, { aliases: ['aam', 'alphonso'], servings: [['cup', 'cup', '1 cup pieces'], ['whole', 'fruit', '1 mango']] }],
  ['papaya', 'Papaya', 'fruits', 'sr', 169926, { aliases: ['papita'], servings: [['cup', 'cup', '1 cup pieces']] }],
  ['orange', 'Orange', 'fruits', 'sr', 169097, { aliases: ['santra', 'narangi'], servings: [['fruit', 'fruit', '1 orange']] }],
  ['grapes', 'Grapes', 'fruits', 'sr', 174683, { aliases: ['angoor', 'angur'], servings: [['ten', '10 grapes', '10 grapes'], ['cup', 'cup', '1 cup']] }],
  ['guava', 'Guava', 'fruits', 'sr', 173044, { aliases: ['amrood', 'amrud', 'peru'], servings: [['fruit', 'fruit', '1 guava']] }],
  ['pomegranate', 'Pomegranate arils', 'fruits', 'sr', 169134, { aliases: ['anaar', 'anar'], servings: [['half-cup', 'arils', '1/2 cup arils']] }],
  ['watermelon', 'Watermelon', 'fruits', 'sr', 167765, { aliases: ['tarbooz', 'tarbuj'], servings: [['cup', 'diced', '1 cup diced']] }],
  ['pineapple', 'Pineapple', 'fruits', 'sr', 169124, { aliases: ['ananas'], servings: [['cup', 'chunks', '1 cup chunks']] }],
  ['chikoo', 'Chikoo (sapodilla)', 'fruits', 'sr', 167759, { aliases: ['chiku', 'sapota', 'sapodilla'], servings: [['fruit', 'sapodilla', '1 chikoo']] }],
  ['jackfruit', 'Jackfruit', 'fruits', 'sr', 174687, { aliases: ['kathal', 'phanas'], servings: [['cup', 'sliced', '1 cup sliced']] }],
  ['dates', 'Dates (Medjool)', 'fruits', 'sr', 168191, { aliases: ['khajoor', 'khajur'], servings: [['date', 'pitted', '1 date']] }],
  ['litchi', 'Litchi', 'fruits', 'sr', 169086, { aliases: ['lychee', 'lichi'], servings: [['fruit', 'fruit', '1 litchi']] }],
  ['strawberries', 'Strawberries', 'fruits', 'sr', 167762, { servings: [['cup', 'whole', '1 cup']] }],
  ['kiwi', 'Kiwi', 'fruits', 'sr', 168153, { aliases: ['kiwifruit'], servings: [['fruit', 'fruit', '1 kiwi']] }],

  // Vegetables
  ['potato', 'Potato, boiled', 'vegetables', 'sr', 170440, { aliases: ['aloo', 'alu', 'batata'], servings: [['medium', 'medium', '1 medium']] }],
  ['onion', 'Onion', 'vegetables', 'sr', 170000, { aliases: ['pyaaz', 'pyaz', 'kanda'], servings: [['medium', 'medium', '1 medium']] }],
  ['tomato', 'Tomato', 'vegetables', 'sr', 170457, { aliases: ['tamatar'], servings: [['medium', 'medium', '1 medium']] }],
  ['spinach', 'Spinach, raw', 'vegetables', 'sr', 168462, { aliases: ['palak'], servings: [['cup', 'cup', '1 cup']] }],
  ['cauliflower', 'Cauliflower', 'vegetables', 'sr', 169986, { aliases: ['gobi', 'phool gobi', 'gobhi'], servings: [['cup', 'chopped', '1 cup chopped']] }],
  ['cabbage', 'Cabbage', 'vegetables', 'sr', 169335, { aliases: ['patta gobi', 'band gobhi'], servings: [['half-cup', 'shredded', '1/2 cup shredded']] }],
  ['okra', 'Okra (bhindi)', 'vegetables', 'sr', 169260, { aliases: ['bhindi', 'ladies finger', 'lady finger'], servings: [['cup', 'cup', '1 cup']] }],
  ['eggplant', 'Brinjal (eggplant)', 'vegetables', 'sr', 169228, { aliases: ['baingan', 'baigan', 'brinjal', 'aubergine'], servings: [['cup', 'cubes', '1 cup cubes']] }],
  ['carrot', 'Carrot', 'vegetables', 'sr', 170393, { aliases: ['gajar'], servings: [['medium', 'medium', '1 medium']] }],
  ['cucumber', 'Cucumber', 'vegetables', 'sr', 168409, { aliases: ['kheera', 'kakdi', 'khira'], servings: [['half-cup', 'slices', '1/2 cup slices']] }],
  ['peas', 'Green peas, boiled', 'vegetables', 'sr', 170420, { aliases: ['matar', 'mattar', 'peas'], servings: [['cup', 'cup', '1 cup']] }],
  ['lauki', 'Lauki (bottle gourd), boiled', 'vegetables', 'sr', 169233, { aliases: ['bottle gourd', 'doodhi', 'ghiya', 'calabash'], servings: [['cup', 'cup', '1 cup']] }],
  ['karela', 'Karela (bitter gourd), boiled', 'vegetables', 'sr', 168394, { aliases: ['bitter gourd', 'bitter melon'], servings: [['cup', 'cup', '1 cup']] }],
  ['sweet-potato', 'Sweet potato, boiled', 'vegetables', 'sr', 168484, { aliases: ['shakarkandi', 'shakarkand'], servings: [['medium', 'medium', '1 medium']] }],
  ['green-beans', 'Green beans', 'vegetables', 'sr', 169961, { aliases: ['french beans', 'beans', 'phali'], servings: [['cup', 'cup', '1 cup']] }],
  ['capsicum', 'Capsicum (green)', 'vegetables', 'sr', 170427, { aliases: ['shimla mirch', 'bell pepper', 'green pepper'], servings: [['medium', 'medium', '1 medium']] }],
  ['beetroot', 'Beetroot', 'vegetables', 'sr', 169145, { aliases: ['chukandar', 'beet'], servings: [['beet', 'beet', '1 beetroot']] }],
  ['broccoli', 'Broccoli', 'vegetables', 'sr', 170379, { servings: [['cup', 'chopped', '1 cup chopped']] }],
  ['mushrooms', 'Mushrooms', 'vegetables', 'sr', 169251, { aliases: ['khumbi', 'mushroom'], servings: [['cup', 'slices', '1 cup sliced']] }],
  ['radish', 'Radish', 'vegetables', 'sr', 169276, { aliases: ['mooli', 'muli'], servings: [['cup', 'slices', '1 cup sliced']] }],
  ['sweet-corn', 'Sweet corn, boiled', 'vegetables', 'sr', 169999, { aliases: ['bhutta', 'makka', 'corn', 'makai'], servings: [['ear', 'medium', '1 medium ear']] }],

  // Dairy
  ['milk-whole', 'Milk, whole (full cream)', 'dairy', 'sr', 171265, { aliases: ['doodh', 'dudh', 'full cream milk', 'milk'], servings: [['cup', 'cup', '1 cup']] }],
  ['milk-toned', 'Milk, 2% fat (toned)', 'dairy', 'survey', 2705386, { aliases: ['doodh', 'toned milk', 'milk'], servings: [['cup', '1 cup', '1 cup']] }],
  ['milk-1', 'Milk, 1% fat (double toned)', 'dairy', 'sr', 170872, { aliases: ['doodh', 'double toned milk', 'low fat milk'], servings: [['cup', 'cup', '1 cup']] }],
  ['milk-skim', 'Milk, skimmed', 'dairy', 'sr', 171269, { aliases: ['doodh', 'skim milk', 'fat free milk'], servings: [['cup', 'cup', '1 cup']] }],
  ['curd', 'Curd / dahi (whole-milk yoghurt)', 'dairy', 'survey', 2705418, { aliases: ['dahi', 'yogurt', 'yoghurt', 'curd'], servings: [['cup', '1 cup', '1 cup']] }],
  ['greek-yoghurt', 'Greek yoghurt, whole milk', 'dairy', 'survey', 2705422, { aliases: ['greek yogurt', 'hung curd'], servings: [['container', 'container', '1 container']] }],
  ['paneer', 'Paneer', 'dairy', 'survey', 2705740, { aliases: ['cottage cheese indian', 'panir'], servings: [['cup', '1 cup', '1 cup cubed']], approx: 'USDA lists paneer with more carbs than most homemade paneer. Check your pack label, or add it as a custom food.' }],
  ['buttermilk', 'Buttermilk (chaas)', 'dairy', 'survey', 2705393, { aliases: ['chaas', 'chhach', 'mattha', 'majjige'], servings: [['cup', '1 cup', '1 cup']] }],
  ['cheddar', 'Cheddar cheese', 'dairy', 'survey', 2705709, { aliases: ['cheese', 'cheese slice'], servings: [['slice', 'slice', '1 slice']] }],
  ['mozzarella', 'Mozzarella, part skim', 'dairy', 'survey', 2705723, { aliases: ['cheese', 'pizza cheese'], servings: [['cup', 'shredded', '1 cup shredded']] }],
  ['cottage-cheese', 'Cottage cheese', 'dairy', 'survey', 2705748, { servings: [['cup', '1 cup', '1 cup']] }],
  ['butter', 'Butter', 'dairy', 'survey', 2710155, { aliases: ['makkhan', 'makhan', 'white butter'], servings: [['tbsp', 'tablespoon', '1 tbsp']] }],
  ['ghee', 'Ghee', 'dairy', 'survey', 2710168, { aliases: ['clarified butter', 'desi ghee'], servings: [['tbsp', 'tablespoon', '1 tbsp']] }],
  ['ice-cream', 'Ice cream, vanilla', 'dairy', 'survey', 2705630, { aliases: ['icecream'], servings: [['cup', '1 cup', '1 cup']] }],

  // Eggs and non-vegetarian
  ['egg-boiled', 'Egg, boiled', 'eggs_nonveg', 'survey', 2707154, { aliases: ['egg', 'anda', 'ande', 'hard boiled egg'], servings: [['egg', '1 egg', '1 egg']] }],
  ['omelette', 'Omelette, no added fat', 'eggs_nonveg', 'survey', 2707205, { aliases: ['omlet', 'anda omelette', 'egg omelet'], servings: [['egg', '1 egg', '1 egg']] }],
  ['omelette-oil', 'Omelette, made with oil', 'eggs_nonveg', 'survey', 2707200, { aliases: ['omlet', 'masala omelette', 'egg bhurji'], servings: [['egg', '1 egg', '1 egg']], approx: RECIPE }],
  ['egg-white', 'Egg white, cooked', 'eggs_nonveg', 'survey', 2707170, { aliases: ['anda safedi', 'egg whites'], servings: [['white', '1 egg white', '1 egg white']] }],
  ['chicken-breast', 'Chicken breast, cooked (no skin)', 'eggs_nonveg', 'survey', 2705956, { aliases: ['murgh', 'chicken', 'grilled chicken'], servings: [['breast', 'medium breast', '1 medium breast']] }],
  ['chicken-thigh', 'Chicken thigh, cooked', 'eggs_nonveg', 'survey', 2706030, { aliases: ['murgh', 'chicken leg', 'chicken'], servings: [['thigh', 'medium', '1 medium thigh']] }],
  ['chicken-wing', 'Chicken wing, cooked', 'eggs_nonveg', 'survey', 2706057, { aliases: ['wings', 'chicken'], servings: [['wing', 'wing', '1 wing']] }],
  ['mutton', 'Mutton (goat), cooked', 'eggs_nonveg', 'survey', 2705908, { aliases: ['gosht', 'goat meat', 'bakra'], servings: [['cup', '1 cup', '1 cup']] }],
  ['lamb-mince', 'Lamb mince (keema), cooked', 'eggs_nonveg', 'sr', 172544, { aliases: ['keema', 'kheema', 'ground lamb', 'mutton keema'], servings: [['serving', '3 oz', '1 serving (3 oz)']] }],
  ['salmon', 'Salmon, cooked', 'eggs_nonveg', 'survey', 2706286, { aliases: ['fish', 'machli'], servings: [['fillet', 'fillet', '1 fillet']] }],
  ['tilapia', 'Tilapia, cooked', 'eggs_nonveg', 'survey', 2706319, { aliases: ['fish', 'machli', 'white fish'], servings: [['fillet', 'small/regular fillet', '1 fillet']] }],
  ['tuna', 'Tuna, canned', 'eggs_nonveg', 'survey', 2706311, { aliases: ['fish', 'tuna fish'], servings: [['can', 'small can', '1 small can']] }],
  ['prawns', 'Prawns, steamed', 'eggs_nonveg', 'survey', 2706363, { aliases: ['jhinga', 'shrimp', 'chingri'], servings: [['prawn', '1 prawn', '1 prawn']] }],

  // Snacks and packaged foods
  ['samosa', 'Samosa', 'snacks', 'survey', 2708730, { aliases: ['samosas', 'singara', 'aloo samosa'], servings: [['large', 'large', '1 samosa'], ['small', 'small', '1 small samosa']], approx: RECIPE }],
  ['pakora', 'Pakora', 'snacks', 'survey', 2710066, { aliases: ['pakoda', 'bhajiya', 'bhaji', 'pakoras'], servings: [['piece', '1 pakora', '1 pakora']], approx: RECIPE }],
  ['vada', 'Vada', 'snacks', 'survey', 2709130, { aliases: ['medu vada', 'wada', 'vadai'], servings: [['piece', 'any size', '1 vada']], approx: RECIPE }],
  ['papad', 'Papad, roasted', 'snacks', 'survey', 2707429, { aliases: ['papadum', 'poppadom', 'appalam'], servings: [['piece', '1 papad', '1 papad']] }],
  ['chutney', 'Sweet chutney', 'snacks', 'survey', 2709309, { aliases: ['imli chutney', 'saunth', 'mango chutney'], servings: [['tbsp', 'tablespoon', '1 tbsp']], approx: 'Values are for a sweet fruit chutney. Mint and coconut chutneys are much lower in sugar.' }],
  ['chips', 'Potato chips', 'snacks', 'survey', 2709422, { aliases: ['wafers', 'crisps', 'aloo chips'], servings: [['bag', 'small single', '1 small bag']] }],
  ['popcorn', 'Popcorn', 'snacks', 'survey', 2708216, { aliases: ['makai', 'pop corn'], servings: [['bag', 'small single', '1 small bag']], approx: 'Varies with how much oil and butter is used.' }],
  ['instant-noodles-dry', 'Instant noodles, dry', 'snacks', 'sr', 171177, { aliases: ['ramen', 'noodles', 'cup noodles', 'masala noodles'], servings: [['pack', 'package', '1 pack (no flavour packet)']] }],
  ['instant-noodles-soup', 'Instant noodle soup, prepared', 'snacks', 'survey', 2709152, { aliases: ['ramen', 'noodles', 'noodle soup'], servings: [['cup', '1 cup', '1 cup']] }],
  ['marie-biscuit', 'Marie biscuits', 'snacks', 'sr', 171867, { aliases: ['biscuit', 'marie', 'tea biscuit'], servings: [['five', 'cookie', '5 biscuits']] }],
  ['cookie', 'Chocolate chip cookie', 'snacks', 'survey', 2707909, { aliases: ['biscuit', 'cookies'], servings: [['medium', 'medium cookie', '1 medium cookie']] }],
  ['pizza', 'Pizza, cheese', 'snacks', 'survey', 2708614, { aliases: ['margherita'], servings: [['slice', 'medium pizza', '1 slice (medium pizza)']], approx: RECIPE }],

  // Nuts and seeds
  ['almonds', 'Almonds', 'nuts_seeds', 'sr', 170567, { aliases: ['badam'], servings: [['oz', '1 oz', '1 oz (about 23 almonds)'], ['almond', 'almond', '1 almond']] }],
  ['cashews', 'Cashews', 'nuts_seeds', 'sr', 170162, { aliases: ['kaju'], servings: [['oz', '1 oz', '1 oz']] }],
  ['walnuts', 'Walnuts', 'nuts_seeds', 'sr', 170187, { aliases: ['akhrot'], servings: [['oz', '1 oz', '1 oz']] }],
  ['pistachios', 'Pistachios', 'nuts_seeds', 'sr', 170184, { aliases: ['pista'], servings: [['oz', '1 oz', '1 oz']] }],
  ['peanuts', 'Peanuts, roasted', 'nuts_seeds', 'sr', 173806, { aliases: ['moongphali', 'mungfali', 'groundnut', 'shengdana'], servings: [['oz', '1 oz', '1 oz']] }],
  ['peanut-butter', 'Peanut butter', 'nuts_seeds', 'sr', 172470, { aliases: ['pb'], servings: [['two-tbsp', '2 tbsp', '2 tbsp']] }],
  ['chia', 'Chia seeds', 'nuts_seeds', 'sr', 170554, { aliases: ['sabja'], servings: [['oz', '1 oz', '1 oz']] }],
  ['flaxseed', 'Flaxseed', 'nuts_seeds', 'sr', 169414, { aliases: ['alsi', 'linseed', 'flax'], servings: [['tbsp', 'tbsp', '1 tbsp']] }],
  ['coconut', 'Coconut, fresh', 'nuts_seeds', 'sr', 170169, { aliases: ['nariyal', 'thengai'], servings: [['piece', 'piece', '1 piece']] }],
  ['makhana', 'Makhana (lotus seeds), dried', 'nuts_seeds', 'sr', 170149, { aliases: ['fox nuts', 'phool makhana', 'lotus seeds'], servings: [['cup', 'cup', '1 cup']] }],

  // Sweets
  ['barfi', 'Barfi', 'sweets', 'survey', 2705700, { aliases: ['burfi', 'milk barfi'], servings: [['piece', 'piece', '1 piece']], approx: RECIPE }],
  ['ladoo', 'Ladoo', 'sweets', 'survey', 2710351, { aliases: ['laddu', 'laddoo', 'besan ladoo', 'motichoor'], servings: [['piece', 'piece', '1 ladoo']], approx: RECIPE }],
  ['kheer', 'Kheer (rice pudding)', 'sweets', 'survey', 2705685, { aliases: ['payasam', 'rice kheer', 'firni'], servings: [['cup', '1 cup', '1 cup']], approx: RECIPE }],
  ['dark-chocolate', 'Dark chocolate (70-85%)', 'sweets', 'sr', 170273, { aliases: ['chocolate'], servings: [['oz', 'oz', '1 oz']] }],
  ['milk-chocolate', 'Milk chocolate', 'sweets', 'sr', 167587, { aliases: ['chocolate'], servings: [['bar', '1.55 oz', '1 bar']] }],
  ['honey', 'Honey', 'sweets', 'sr', 169640, { aliases: ['shahad', 'madhu'], servings: [['tbsp', 'tbsp', '1 tbsp']] }],
  ['sugar', 'Sugar', 'sweets', 'sr', 169655, { aliases: ['cheeni', 'chini', 'shakkar'], servings: [['tsp', 'tsp', '1 tsp']] }],

  // Beverages
  ['tea', 'Tea, black (no milk or sugar)', 'beverages', 'sr', 173227, { aliases: ['chai', 'black tea'], servings: [['cup', 'cup', '1 cup']] }],
  ['coffee', 'Coffee, black', 'beverages', 'survey', 2710375, { aliases: ['black coffee', 'americano'], servings: [['cup', '1 cup', '1 cup']] }],
  ['soy-milk', 'Soy milk', 'beverages', 'sr', 172446, { aliases: ['soya milk'], servings: [['cup', 'cup', '1 cup']] }],
  ['almond-milk', 'Almond milk, unsweetened', 'beverages', 'sr', 174832, { aliases: ['badam milk'], servings: [['cup', 'cup', '1 cup']] }],

  // Fats and oils
  ['mustard-oil', 'Mustard oil', 'fats_oils', 'sr', 172337, { aliases: ['sarson ka tel', 'sarson tel'], servings: [['tbsp', 'tbsp', '1 tbsp'], ['tsp', 'tsp', '1 tsp']] }],
  ['olive-oil', 'Olive oil', 'fats_oils', 'sr', 171413, { servings: [['tbsp', 'tablespoon', '1 tbsp'], ['tsp', 'tsp', '1 tsp']] }],
  ['coconut-oil', 'Coconut oil', 'fats_oils', 'sr', 171412, { aliases: ['nariyal tel'], servings: [['tbsp', 'tbsp', '1 tbsp']] }],
  ['soybean-oil', 'Soybean oil', 'fats_oils', 'sr', 171411, { aliases: ['refined oil', 'cooking oil', 'vegetable oil'], servings: [['tbsp', 'tbsp', '1 tbsp']] }],
  ['peanut-oil', 'Groundnut oil', 'fats_oils', 'sr', 171410, { aliases: ['peanut oil', 'moongphali tel'], servings: [['tbsp', 'tbsp', '1 tbsp']] }],

  // Protein sources
  ['whey', 'Whey protein isolate', 'protein', 'sr', 173177, { aliases: ['protein powder', 'whey isolate', 'protein shake'], servings: [['scoop', 'scoop', '1 scoop', 3]], approx: 'Brands differ. For your own powder, add it as a custom food from its label.' }],
  ['tofu', 'Tofu, firm', 'protein', 'sr', 172475, { aliases: ['soya paneer', 'bean curd'], servings: [['quarter-block', 'block', '1/4 block']] }],
  ['tempeh', 'Tempeh', 'protein', 'sr', 174272, { servings: [['cup', 'cup', '1 cup']] }],
];
