/**
 * Fork: groceries Beacon knows by name, in English and Swedish, so "2 cups
 * milk" in a recipe and "mjölk" on the shopping list are one thing to buy.
 * One per line: English name | Swedish name | other names | flags.
 * Flags: p = pantry (usually in the cupboard), x = never bought (water),
 * l = loose: "6 eggs" counts eggs, where "2 milk" counts cartons.
 * English plurals are matched without listing them; Swedish ones are listed.
 * Anything not here still works, it just only merges with its own name.
 */
const TABLE = `
Milk | Mjölk | mellanmjölk, standardmjölk, lättmjölk, minimjölk, whole milk |
Oat milk | Havredryck | havremjölk, oat drink |
Butter | Smör | unsalted butter, salted butter |
Margarine | Margarin | bregott |
Cream | Grädde | vispgrädde, heavy cream, whipping cream, heavy whipping cream, double cream |
Cooking cream | Matlagningsgrädde | matgrädde, single cream, half and half |
Sour cream | Gräddfil | |
Crème fraîche | Crème fraiche | creme fraiche |
Yoghurt | Yoghurt | yogurt, plain yogurt, greek yogurt, greek yoghurt, naturell yoghurt, naturell |
Filmjölk | Filmjölk | fil |
Eggs | Ägg | egg, egg yolk, egg white | l
Cheese | Ost | hårdost |
Cheddar | Cheddar | cheddar cheese, cheddarost |
Parmesan | Parmesan | parmesan cheese, parmigiano, parmigiano reggiano, parmesanost |
Mozzarella | Mozzarella | mozzarella cheese |
Feta | Fetaost | feta cheese, salladsost |
Halloumi | Halloumi | halloumi cheese |
Ricotta | Ricotta | ricotta cheese |
Cream cheese | Färskost | philadelphia |
Cottage cheese | Keso | |
Tofu | Tofu | firm tofu, silken tofu |
Bread | Bröd | white bread, sandwich bread, limpa, rostbröd, toast |
Sourdough bread | Surdegsbröd | |
Crispbread | Knäckebröd | |
Tortillas | Tortillabröd | flour tortilla, corn tortilla, tortillas | l
Naan | Naanbröd | naan bread |
Pita bread | Pitabröd | pita |
Bananas | Bananer | banan | l
Apples | Äpplen | äpple | l
Pears | Päron | | l
Oranges | Apelsiner | apelsin | l
Lemons | Citroner | citron, lemon juice, lemon zest, citronsaft | l
Limes | Lime | lime juice, limefrukt | l
Grapes | Vindruvor | druvor |
Strawberries | Jordgubbar | |
Blueberries | Blåbär | |
Raspberries | Hallon | |
Avocados | Avokado | avokador | l
Potatoes | Potatis | potatisar, yukon gold potato, russet potato, baking potato | l
Sweet potatoes | Sötpotatis | | l
Onions | Lök | lökar, gul lök, gula lökar, yellow onion, white onion | l
Red onions | Rödlök | rödlökar, röd lök | l
Shallots | Schalottenlök | schalottenlökar | l
Spring onions | Salladslök | scallion, green onion, spring onion, scallion white, scallion green, salladslökar | l
Leeks | Purjolök | purjo | l
Garlic | Vitlök | vitlöksklyfta, vitlöksklyftor, garlic clove, vitlökar | l
Ginger | Ingefära | fresh ginger, gingerroot |
Carrots | Morötter | morot | l
Celery | Blekselleri | selleri |
Beetroot | Rödbetor | beet, beetroot, rödbeta | l
Cabbage | Vitkål | white cabbage, green cabbage |
Kale | Grönkål | lacinato kale, svartkål |
Spinach | Spenat | babyspenat |
Lettuce | Sallad | isbergssallad, romansallad, romaine, romaine lettuce |
Rocket | Ruccola | arugula, rucola |
Broccoli | Broccoli | broccoli floret |
Cauliflower | Blomkål | blomkålshuvud |
Cucumbers | Gurka | gurkor | l
Tomatoes | Tomater | tomat, plum tomato | l
Cherry tomatoes | Körsbärstomater | körsbärstomat, cocktailtomater, grape tomato | l
Bell peppers | Paprika | bell pepper, red pepper, red bell pepper, green pepper, green bell pepper, yellow pepper, röd paprika, paprikor | l
Chillies | Chili | chilli, green bird chilli, red bird chilli, red chilli, green chilli, bird chilli, chili pepper, serrano, jalapeño, färsk chili | l
Aubergines | Aubergine | eggplant, auberginer | l
Courgettes | Zucchini | courgette, squash | l
Butternut squash | Butternutpumpa | butternut |
Mushrooms | Champinjoner | champinjon, button mushroom, white button mushroom, white mushroom, cremini mushroom | l
Corn | Majs | sweetcorn, majskorn |
Green beans | Haricots verts | gröna bönor |
Peas | Ärtor | frozen pea, green pea, gröna ärtor |
Basil | Basilika | basil leaf |
Parsley | Persilja | parsley leaf, flat leaf parsley, italian parsley |
Fresh coriander | Koriander | cilantro, coriander, coriander leaf, cilantro leaf, färsk koriander |
Dill | Dill | |
Mint | Mynta | mint leaf |
Chives | Gräslök | chive |
Fresh thyme | Färsk timjan | |
Rosemary | Rosmarin | rosemary leaf |
Sage | Salvia | sage leaf |
Fresh oregano | Färsk oregano | oregano leaf |
Chicken | Kyckling | whole chicken |
Chicken breasts | Kycklingbröst | chicken breast, kycklingbröstfilé, kycklingfilé | l
Chicken thighs | Kycklinglårfilé | chicken thigh, kycklinglår | l
Mince | Köttfärs | ground beef, minced beef, beef mince, nötfärs, blandfärs, färs |
Bacon | Bacon | |
Ham | Skinka | |
Sausages | Korv | sausage, falukorv | l
Salmon | Lax | salmon fillet, laxfilé |
Cod | Torsk | torskfilé |
Prawns | Räkor | shrimp, prawn |
Tuna | Tonfisk | canned tuna |
Canned tomatoes | Krossade tomater | crushed tomato, chopped tomato, diced tomato, canned tomato, peeled tomato, whole peeled tomato, tomatkross, konserverade tomater |
Tomato paste | Tomatpuré | tomato puree, tomatpure |
Passata | Passerade tomater | tomato passata |
Coconut milk | Kokosmjölk | canned coconut milk |
Chickpeas | Kikärtor | kikärter, garbanzo bean |
Dried chickpeas | Torkade kikärtor | |
Black beans | Svarta bönor | |
Kidney beans | Kidneybönor | red kidney bean |
White beans | Vita bönor | cannellini bean, butter bean |
Red lentils | Röda linser | |
Lentils | Linser | green lentil, brown lentil, puy lentil, gröna linser |
Pasta | Pasta | makaroner, macaroni |
Spaghetti | Spaghetti | spagetti |
Penne | Penne | |
Rice | Ris | white rice, long grain rice, long grain white rice |
Brown rice | Råris | fullkornsris |
Sushi rice | Sushiris | short grain rice, short grain white rice |
Basmati rice | Basmatiris | |
Jasmine rice | Jasminris | |
Couscous | Couscous | |
Bulgur | Bulgur | bulgur wheat |
Quinoa | Quinoa | |
Noodles | Nudlar | egg noodle, rice noodle |
Oats | Havregryn | rolled oat, oatmeal |
Cereal | Flingor | müsli, muesli, granola |
Breadcrumbs | Ströbröd | bread crumb, breadcrumb, panko, panko bread crumb, panko breadcrumb |
Peanut butter | Jordnötssmör | |
Peanuts | Jordnötter | shelled peanut |
Cashews | Cashewnötter | cashew nut |
Almonds | Mandel | mandlar |
Walnuts | Valnötter | |
Pistachios | Pistagenötter | |
Pine nuts | Pinjenötter | |
Tahini | Tahini | sesame paste |
Miso | Misopasta | miso paste, white miso paste, red miso paste, white miso, red miso |
Kimchi | Kimchi | |
Capers | Kapris | |
Radishes | Rädisor | rädisa | l
Red cabbage | Rödkål | |
Shiitake mushrooms | Shiitakesvamp | shiitake, shiitake mushroom cap | l
Pecorino | Pecorino | pecorino romano |
White wine | Vitt vin | |
Red wine | Rödvin | |
Olives | Oliver | kalamata olive, green olive |
Hummus | Hummus | |
Coffee | Kaffe | bryggkaffe |
Tea | Te | |
Juice | Juice | apelsinjuice, orange juice |
Crisps | Chips | potato chip, potatischips |
Chocolate | Choklad | |
Toilet paper | Toalettpapper | toapapper |
Paper towels | Hushållspapper | kitchen roll |
Washing-up liquid | Diskmedel | dish soap |
Dishwasher tablets | Maskindiskmedel | disktabletter |
Laundry detergent | Tvättmedel | |
Nappies | Blöjor | diaper |
Salt | Salt | kosher salt, sea salt, table salt, flingsalt, diamond crystal kosher salt | p
Black pepper | Svartpeppar | pepper, black peppercorn, peppar | p
White pepper | Vitpeppar | | p
Olive oil | Olivolja | extra virgin olive oil | p
Cooking oil | Rapsolja | oil, vegetable oil, canola oil, neutral oil, sunflower oil, rapeseed oil, olja, matolja, solrosolja | p
Sesame oil | Sesamolja | toasted sesame oil | p
Flour | Vetemjöl | all purpose flour, bread flour, plain flour, wheat flour, mjöl | p
Sugar | Socker | granulated sugar, white sugar, caster sugar, strösocker | p
Brown sugar | Farinsocker | light brown sugar, dark brown sugar | p
Icing sugar | Florsocker | powdered sugar | p
Honey | Honung | | p
Baking powder | Bakpulver | | p
Baking soda | Bikarbonat | bicarbonate of soda | p
Yeast | Jäst | dry yeast, instant yeast, torrjäst | p
Vanilla | Vanilj | vanilla extract, vaniljsocker, vanilla sugar | p
Cornflour | Majsstärkelse | cornstarch, corn starch, maizena | p
Potato starch | Potatismjöl | | p
Soy sauce | Sojasås | soja, light soy sauce, dark soy sauce, soya | p
Fish sauce | Fisksås | | p
Vinegar | Vinäger | white vinegar, ättika | p
White wine vinegar | Vitvinsvinäger | | p
Red wine vinegar | Rödvinsvinäger | | p
Rice vinegar | Risvinäger | | p
Balsamic vinegar | Balsamvinäger | balsamico | p
Mustard | Senap | dijon mustard, dijonsenap | p
Ketchup | Ketchup | | p
Mayonnaise | Majonnäs | | p
Stock | Buljong | vegetable stock, vegetable broth, chicken stock, chicken broth, stock cube, bouillon, buljongtärning, buljongtärningar, grönsaksbuljong, kycklingbuljong | p
Oregano | Oregano | dried oregano | p
Dried thyme | Timjan | thyme | p
Cumin | Spiskummin | ground cumin, cumin seed | p
Ground coriander | Malen koriander | coriander seed, ground coriander seed | p
Turmeric | Gurkmeja | ground turmeric | p
Paprika powder | Paprikapulver | smoked paprika, sweet paprika, hot paprika | p
Cinnamon | Kanel | ground cinnamon, cinnamon stick | p
Cardamom | Kardemumma | ground cardamom, cardamom pod | p
Ground ginger | Malen ingefära | | p
Ground cloves | Kryddnejlika | | p
Nutmeg | Muskot | | p
Cayenne | Cayennepeppar | cayenne pepper | p
Chilli flakes | Chiliflingor | red pepper flake, chilli flake, chile flake | p
Chilli powder | Chilipulver | | p
Garam masala | Garam masala | | p
Curry powder | Curry | currypulver | p
Garlic powder | Vitlökspulver | | p
Onion powder | Lökpulver | | p
Hoisin sauce | Hoisinsås | | p
Chilli oil | Chiliolja | | p
Nutritional yeast | Näringsjäst | | p
Bay leaves | Lagerblad | bay leaf | p
Sesame seeds | Sesamfrön | toasted sesame seed, sesame seed | p
Water | Vatten | ice, ice water, boiling water, warm water, cold water | x
`;

export interface Grocery {
  /** Stable id: the English name in lower case. */
  key: string;
  name: string;
  sv: string;
  /** Every name it goes by, as lower-case words. */
  forms: string[];
  pantry: boolean;
  never: boolean;
  loose: boolean;
}

export const GROCERIES: Grocery[] = TABLE.trim().split('\n').map((row) => {
  const [name, sv, others = '', flags = ''] = row.split('|').map((part) => part.trim());
  return {
    key: name.toLowerCase(),
    name,
    sv,
    forms: [name, sv, ...others.split(',')].map((form) => form.trim().toLowerCase().replace(/-/g, ' ')).filter(Boolean),
    pantry: flags.includes('p'),
    never: flags.includes('x'),
    loose: flags.includes('l'),
  };
});

export const GROCERY_BY_KEY = new Map(GROCERIES.map((item) => [item.key, item]));
