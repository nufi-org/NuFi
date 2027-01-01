// Builds discover_catalog batch files for the v2.2 dish pipeline.
// Each dish becomes one catalog envelope (no USDA decomposition in this mode).
import fs from "node:fs";
import path from "node:path";
import { STORAGE_PLAN, USDA_RELEASE, emptyValidation } from "../scripts/dishPipeline/envelope.mjs";

const R = {
  EG: ["EG"], LEV: ["LB", "SY", "JO", "PS"], GULF: ["SA", "AE", "KW", "QA", "BH", "OM"],
  YE: ["YE"], IQ: ["IQ"], MA: ["MA"], DZ: ["DZ"], TN: ["TN"], LY: ["LY"],
  SD: ["SD"], IR: ["IR"], TR: ["TR"], KURD: ["IQ", "TR", "SY"],
};

// [regionKey, slug, nameEn, nameAr, aliasesEn[], aliasesAr[], family, variantOf(slug|null), dishType, category]
const DISHES = [
  // Egypt
  ["EG", "koshari", "Koshari", "كشري", ["Kushari", "Koshary", "Egyptian koshari"], ["كشرى"], "family.koshari", null, "composite", "main"],
  ["EG", "ful-medames", "Ful Medames", "فول مدمس", ["Foul Medammes", "Fool medames", "Ful"], ["فول"], "family.ful-medames", null, "composite", "breakfast"],
  ["EG", "taameya", "Taameya", "طعمية", ["Egyptian falafel", "Tameya"], ["طعمية مصرية"], "family.falafel", "dish.levant.falafel", "composite", "street_food"],
  ["EG", "molokhia", "Egyptian Molokhia", "ملوخية مصرية", ["Molokhiya", "Mloukhia"], ["ملوخية"], "family.molokhia", null, "composite", "stew"],
  ["EG", "mahshi", "Mahshi", "محشي", ["Egyptian stuffed vegetables", "Mahshy"], ["محشي ورق عنب", "محشي خضار"], "family.mahshi", null, "composite", "stuffed_vegetables"],
  ["EG", "mahshi-karomb", "Stuffed Cabbage", "محشي كرنب", ["Mahshi kromb", "Cabbage rolls"], ["محشي كرنب بلدي"], "family.mahshi", "dish.egypt.mahshi", "composite", "stuffed_vegetables"],
  ["EG", "hawawshi", "Hawawshi", "حواوشي", ["Hawawshy", "Hawawshi baladi"], ["حواوشي بلدي"], "family.hawawshi", null, "composite", "street_food"],
  ["EG", "feteer-meshaltet", "Feteer Meshaltet", "فطير مشلتت", ["Feteer meshaltet", "Egyptian layered pastry"], ["فطير مشلتت مصري"], "family.feteer", null, "composite", "breads_pastries"],
  ["EG", "macaroni-bechamel", "Macaroni Bechamel", "مكرونة بشاميل", ["Bechamel pasta", "Egyptian lasagna"], ["مكرونة بالبشاميل"], "family.macaroni-bechamel", null, "composite", "main"],
  ["EG", "bamia", "Bamia", "بامية", ["Okra stew", "Bamya stew"], ["بامية باللحم"], "family.bamia", null, "composite", "stew"],
  ["EG", "kawaree", "Kawaree", "كوارع", ["Egyptian trotters stew", "Kawarea"], ["كوارع مصرية"], "family.kawaree", null, "composite", "stew"],
  ["EG", "fattah", "Fattah", "فتة", ["Fattah baladi", "Egyptian fattah"], ["فتة بلدي"], "family.fattah", null, "composite", "main"],
  ["EG", "sayadiyah", "Sayadiyah", "صيادية", ["Sayadieh", "Fisherman rice"], ["صيادية سمك"], "family.sayadiyah", null, "composite", "main"],
  ["EG", "hamam-mahshi", "Stuffed Pigeon", "حمام محشي", ["Hamam mahshi", "Stuffed squab"], ["حمام محشي أرز"], "family.hamam-mahshi", null, "composite", "main"],
  ["EG", "kebda-iskandarani", "Alexandrian Liver", "كبدة إسكندراني", ["Kebda Iskandarani", "Alexandrian beef liver"], ["كبدة إسكندراني"], "family.kebda", null, "composite", "street_food"],
  ["EG", "feseekh", "Feseekh", "فسيخ", ["Fesikh", "Fermented mullet"], ["فسيخ"], "family.feseekh", null, "single", "main"],
  ["EG", "roz-bel-laban", "Rice Pudding", "رز بلبن", ["Roz bel laban", "Egyptian rice pudding"], ["رز باللبن"], "family.rice-pudding", null, "composite", "dessert"],
  ["EG", "umm-ali", "Umm Ali", "أم علي", ["Om Ali", "Umm Ali bread pudding"], ["أم علي بالمكسرات"], "family.umm-ali", null, "composite", "dessert"],
  ["EG", "basbousa", "Basbousa", "بسبوسة", ["Basbosa", "Semolina cake"], ["بسبوسة بالسميد"], "family.basbousa", null, "composite", "dessert"],
  ["EG", "luqmet-el-qadi", "Luqmet El Qadi", "لقمة القاضي", ["Awameh", "Loukoumades", "Luqaimat-style fritters"], ["عوامة", "لقمة القاضي"], "family.luqmet-el-qadi", null, "composite", "dessert"],
  ["EG", "sambousek", "Sambousek", "سمبوسك", ["Sambosa", "Sambusak", "Samosa"], ["سمبوسة", "سمبوسك"], "family.sambousek", null, "composite", "breads_pastries"],
  ["EG", "domyatiyya", "Domyatiyya", "دمياطية", ["Dumyatiyya", "Damietta dessert"], ["دمياطية"], "family.domyatiyya", null, "composite", "dessert"],
  ["EG", "bisara", "Bisara", "بسارة", ["Bissara", "Fava bean dip"], ["بصارة"], "family.bisara", null, "composite", "dips"],
  ["EG", "shorbat-adas", "Lentil Soup", "شوربة عدس", ["Shorbat adas", "Lentil shorba"], ["شوربة عدس"], "family.lentil-soup", null, "composite", "stew"],
  ["EG", "warak-enab", "Stuffed Vine Leaves", "ورق عنب", ["Yalanji", "Dolma", "Waraq enab"], ["يلانجي", "ورق عنب"], "family.stuffed-vine-leaves", null, "composite", "stuffed_vegetables"],

  // Levant
  ["LEV", "falafel", "Falafel", "فلافل", ["Felafel", "Levantine falafel"], ["فلافل شامية"], "family.falafel", null, "composite", "street_food"],
  ["LEV", "hummus", "Hummus", "حمص", ["Hummus bi tahini", "Houmous"], ["حمص بطحينة"], "family.hummus", null, "composite", "dips"],
  ["LEV", "mutabbal", "Mutabbal", "متبل", ["Baba ghanoush", "Moutabal", "Baba ghanouj"], ["بابا غنوج"], "family.mutabbal", null, "composite", "dips"],
  ["LEV", "tabbouleh", "Tabbouleh", "تبولة", ["Tabouli", "Tabouleh"], ["تبولي"], "family.tabbouleh", null, "composite", "salads"],
  ["LEV", "fattoush", "Fattoush", "فتوش", ["Fattouche", "Fattush"], ["فتوش شامي"], "family.fattoush", null, "composite", "salads"],
  ["LEV", "muhammara", "Muhammara", "محمرة", ["Muhammara dip", "Red pepper walnut dip"], ["محمرة حلبية"], "family.muhammara", null, "composite", "dips"],
  ["LEV", "labneh", "Labneh", "لبنة", ["Labne", "Labna"], ["لبنة شامية"], "family.labneh", null, "composite", "breakfast"],
  ["LEV", "shanklish", "Shanklish", "شنكليش", ["Shankleesh", "Aged cheese balls"], ["شنكليش"], "family.shanklish", null, "single", "breakfast"],
  ["LEV", "manakish-zaatar", "Za'atar Manakish", "مناقيش زعتر", ["Manousheh", "Manaqish", "Zaatar flatbread"], ["منقوشة زعتر"], "family.manakish", null, "composite", "breads_pastries"],
  ["LEV", "manakish-cheese", "Cheese Manakish", "مناقيش جبنة", ["Cheese manousheh", "Jibneh manakish"], ["منقوشة جبنة"], "family.manakish", "dish.levant.manakish-zaatar", "composite", "breads_pastries"],
  ["LEV", "lahm-bi-ajein", "Lahm Bi Ajeen", "لحم بعجين", ["Lahm b ajeen", "Meat flatbread"], ["لحم بعجين"], "family.lahm-bi-ajein", null, "composite", "breads_pastries"],
  ["LEV", "sfiha", "Sfiha", "صفيحة", ["Safiha", "Sfeeha"], ["صفيحة بعلبكية"], "family.sfiha", null, "composite", "breads_pastries"],
  ["LEV", "fatayer", "Fatayer", "فطاير", ["Spinach fatayer", "Fatayer sabanekh"], ["فطاير سبانخ"], "family.fatayer", null, "composite", "breads_pastries"],
  ["LEV", "shawarma", "Shawarma", "شاورما", ["Shawerma", "Shwarma"], ["شاورما دجاج", "شاورما لحمة"], "family.shawarma", null, "composite", "street_food"],
  ["LEV", "shish-taouk", "Shish Taouk", "شيش طاووق", ["Shish tawook", "Chicken skewers"], ["شيش طاووق"], "family.shish-taouk", null, "composite", "grills"],
  ["LEV", "kofta-kebab", "Kofta Kebab", "كفتة كباب", ["Kafta", "Kufta", "Kofta"], ["كفتة مشوية"], "family.kofta", null, "composite", "grills"],
  ["LEV", "kibbeh", "Kibbeh", "كبة", ["Kubba", "Kibbeh makliyeh", "Fried kibbeh"], ["كبة مقلية"], "family.kibbeh", null, "composite", "street_food"],
  ["LEV", "kibbeh-nayyeh", "Kibbeh Nayyeh", "كبة نية", ["Raw kibbeh", "Kibbe nayye"], ["كبة نية"], "family.kibbeh", "dish.levant.kibbeh", "composite", "mains"],
  ["LEV", "kibbeh-bil-sanieh", "Kibbeh Bil Sanieh", "كبة بالصينية", ["Baked kibbeh", "Kibbeh tray"], ["كبة بالصينية"], "family.kibbeh", "dish.levant.kibbeh", "composite", "mains"],
  ["LEV", "musakhan", "Musakhan", "مسخن", ["Mussakhan", "Musakhan chicken"], ["مسخن فلسطيني"], "family.musakhan", null, "composite", "mains"],
  ["LEV", "mansaf", "Mansaf", "منسف", ["Mansaf lamb", "Jordanian mansaf"], ["منسف أردني"], "family.mansaf", null, "composite", "mains"],
  ["LEV", "maqluba", "Maqluba", "مقلوبة", ["Maqlooba", "Maklouba"], ["مقلوبة"], "family.maqluba", null, "composite", "mains"],
  ["LEV", "freekeh-soup", "Freekeh Soup", "شوربة فريكة", ["Shorbat freekeh", "Green wheat soup"], ["شوربة فريكة"], "family.freekeh-soup", null, "composite", "stew"],
  ["LEV", "fattet-hummus", "Fattet Hummus", "فتة حمص", ["Fatteh hummus", "Chickpea fatteh"], ["فتة حمص"], "family.fattah", "dish.egypt.fattah", "composite", "breakfast"],
  ["LEV", "molokhia-levantine", "Levantine Molokhia", "ملوخية شامية", ["Shami molokhia", "Molokhia bil dajaj"], ["ملوخية بالدجاج"], "family.molokhia", "dish.egypt.molokhia", "composite", "stew"],
  ["LEV", "maamoul", "Maamoul", "معمول", ["Ma'amoul", "Date maamoul"], ["معمول بالتمر"], "family.maamoul", null, "composite", "desserts"],
  ["LEV", "baklava", "Baklava", "بقلاوة", ["Baklawa", "Baclava"], ["بقلاوة بالفستق"], "family.baklava", null, "composite", "desserts"],
  ["LEV", "knafeh", "Knafeh", "كنافة", ["Kunafa", "Kunafeh", "Knafeh naameh"], ["كنافة ناعمة", "كنافة"], "family.knafeh", null, "composite", "desserts"],
  ["LEV", "halawet-el-jibn", "Halawet El Jibn", "حلاوة الجبن", ["Halawet el jibn", "Cheese rolls dessert"], ["حلاوة الجبن"], "family.halawet-el-jibn", null, "composite", "desserts"],
  ["LEV", "muhallabiyeh", "Muhallabiyeh", "مهلبية", ["Muhallebi", "Milk pudding"], ["مهلبية"], "family.muhallabiyeh", null, "composite", "desserts"],
  ["LEV", "atayef", "Atayef", "قطايف", ["Qatayef", "Atayef bil ashta"], ["قطايف"], "family.atayef", null, "composite", "desserts"],
  ["LEV", "tarator", "Tarator", "طرطور", ["Tahini sauce", "Tarator sauce"], ["صلصة الطحينة"], "family.tarator", null, "composite", "sauces"],
  ["LEV", "toum", "Toum", "توم", ["Garlic sauce", "Toum garlic paste"], ["صلصة الثوم"], "family.toum", null, "composite", "sauces"],
  ["LEV", "zaatar", "Za'atar", "زعتر", ["Zaatar spice blend", "Za'atar mix"], ["خلطة الزعتر"], "family.zaatar", null, "single", "spice_blends"],
  ["LEV", "sumac", "Sumac", "سماق", ["Sumac spice", "Summaq"], ["سماق"], "family.sumac", null, "single", "spice_blends"],
  ["LEV", "baharat", "Baharat", "بهارات", ["Seven spices", "Baharat blend"], ["بهارات سبع"], "family.baharat", null, "single", "spice_blends"],
  ["LEV", "duqqa", "Duqqa", "دقة", ["Dukkah", "Duqqa mix"], ["دقة مصري"], "family.duqqa", null, "single", "spice_blends"],
  ["LEV", "halva", "Halva", "حلاوة طحينية", ["Halawa", "Tahini halva"], ["حلاوة طحينية"], "family.halva", null, "composite", "desserts"],
  ["LEV", "shakshuka", "Shakshuka", "شكشوكة", ["Shakshouka", "Eggs in tomato sauce"], ["شكشوكة بالبيض"], "family.shakshuka", null, "composite", "breakfast"],

  // Gulf / Arabian Peninsula
  ["GULF", "kabsa", "Kabsa", "كبسة", ["Kabsah", "Saudi kabsa"], ["كبسة سعودية"], "family.kabsa", null, "composite", "mains"],
  ["GULF", "machboos", "Machboos", "مجبوس", ["Majboos", "Machbous"], ["مجبوس كويتي"], "family.kabsa", "dish.gulf.kabsa", "composite", "mains"],
  ["GULF", "mandi", "Mandi", "مندي", ["Mandi rice", "Lamb mandi"], ["مندي لحم"], "family.mandi", null, "composite", "mains"],
  ["GULF", "harees", "Harees", "هريس", ["Hareesa", "Harissa porridge", "Jareesh-style porridge"], ["هريس"],
    "family.harees", null, "composite", "mains"],
  ["GULF", "tharid", "Tharid", "ثريد", ["Thareed", "Trid"], ["ثريد"], "family.tharid", null, "composite", "mains"],
  ["GULF", "jareesh", "Jareesh", "جريش", ["Jreesh", "Crushed wheat porridge"], ["جريش"], "family.jareesh", null, "composite", "mains"],
  ["GULF", "marqooq", "Marqooq", "مرقوق", ["Margoog", "Muraqooq"], ["مرقوق"], "family.marqooq", null, "composite", "stew"],
  ["GULF", "saloona", "Saloona", "صالونة", ["Salona", "Gulf vegetable stew"], ["صالونة"], "family.saloona", null, "composite", "stew"],
  ["GULF", "balaleet", "Balaleet", "بلاليط", ["Balaleet vermicelli", "Sweet vermicelli omelette"], ["بلاليط"], "family.balaleet", null, "composite", "breakfast"],
  ["GULF", "luqaimat", "Luqaimat", "لقيمات", ["Luqaymat", "Lugaimat"], ["لقيمات"], "family.luqmet-el-qadi", "dish.egypt.luqmet-el-qadi", "composite", "desserts"],
  ["GULF", "khanfaroosh", "Khanfaroosh", "خنفروش", ["Khanfroosh", "Khanfaroush"], ["خنفروش"], "family.khanfaroosh", null, "composite", "desserts"],
  ["GULF", "raqaq", "Raqaq", "رقاق", ["Rgag", "Rakakat bread"], ["رقاق"], "family.raqaq", null, "composite", "breads_pastries"],
  ["GULF", "chebab", "Chebab", "خباب", ["Chbab", "Emirati pancake"], ["خباب إماراتي"], "family.chebab", null, "composite", "breakfast"],
  ["GULF", "qahwa", "Arabic Coffee", "قهوة عربية", ["Qahwah", "Gulf coffee"], ["قهوة عربية"], "family.arabic-coffee", null, "single", "beverages"],
  ["GULF", "karak", "Karak Tea", "شاي كرك", ["Karak chai", "Karak tea"], ["شاي كرك"], "family.karak", null, "single", "beverages"],
  ["GULF", "jallab", "Jallab", "جلاب", ["Jallab drink", "Jellab"], ["جلاب"], "family.jallab", null, "single", "beverages"],
  ["GULF", "laban-drink", "Laban Drink", "لبن", ["Ayran", "Laban beverage"], ["لبن رائب"], "family.laban-drink", null, "single", "beverages"],
  ["GULF", "sago", "Sago", "ساقو", ["Sagoo", "Sago pudding"], ["ساقو"], "family.sago", null, "composite", "desserts"],
  ["GULF", "sulaimani", "Sulaimani Tea", "شاي سليماني", ["Suleimani chai", "Black tea with lemon"], ["شاي سليماني"], "family.tea", null, "single", "beverages"],

  // Yemen
  ["YE", "saltah", "Saltah", "سلتة", ["Saltah stew", "Seltah"], ["سلتة يمنية"], "family.saltah", null, "composite", "stew"],
  ["YE", "fahsa", "Fahsa", "فحسة", ["Fahseh", "Yemeni meat stew"], ["فحسة يمنية"], "family.fahsa", null, "composite", "stew"],
  ["YE", "bint-al-sahn", "Bint Al Sahn", "بنت الصحن", ["Bint al sahn", "Yemeni honey pastry"], ["بنت الصحن"], "family.bint-al-sahn", null, "composite", "desserts"],
  ["YE", "zurbian", "Zurbian", "زربيان", ["Zurbiyan", "Yemeni spiced rice"], ["زربيان"], "family.zurbian", null, "composite", "mains"],
  ["YE", "aqeedah", "Aqeedah", "عقيقة", ["Aqeda", "Yemeni meat and bread stew"], ["عقيقة يمنية"], "family.aqeedah", null, "composite", "mains"],
  ["YE", "shafoot", "Shafoot", "شفوت", ["Shafout", "Yemeni yogurt bread salad"], ["شفوت"], "family.shafoot", null, "composite", "salads"],
  ["YE", "sahawiq", "Sahawiq", "سحاوق", ["Sahawiq sauce", "Yemeni chili sauce"], ["سحاوق"], "family.sahawiq", null, "composite", "sauces"],
  ["YE", "masoub", "Masoub", "معصوب", ["Masoob", "Banana bread dessert"], ["معصوب"], "family.masoub", null, "composite", "breakfast"],
  ["YE", "areeka", "Areeka", "عريكة", ["Arika", "Yemeni banana bread mash"], ["عريكة"], "family.areeka", null, "composite", "breakfast"],
  ["YE", "haradh", "Haradh", "حرض", ["Hareedh", "Yemeni lentil wheat stew"], ["حرض يمني"], "family.haradh", null, "composite", "stew"],
  ["YE", "qishr", "Qishr", "قشر", ["Qishr coffee husk drink", "Yemeni qishr"], ["قشر يمني"], "family.qishr", null, "single", "beverages"],

  // Iraq
  ["IQ", "masgouf", "Masgouf", "مسكوف", ["Masgoof", "Iraqi grilled carp"], ["مسكوف عراقي"], "family.masgouf", null, "composite", "mains"],
  ["IQ", "iraqi-dolma", "Iraqi Dolma", "دولمة", ["Dolma", "Iraqi stuffed vegetables"], ["دولمة عراقية"], "family.iraqi-dolma", null, "composite", "stuffed_vegetables"],
  ["IQ", "iraqi-biryani", "Iraqi Biryani", "برياني عراقي", ["Timman biryani", "Baghdadi biryani"], ["برياني بغدادي"], "family.iraqi-biryani", null, "composite", "mains"],
  ["IQ", "tepsi-baytinijan", "Tepsi Baytinijan", "تيبسي باذنجان", ["Tepsii baytinijan", "Iraqi eggplant tray"], ["تيبسي باذنجان"], "family.tepsi-baytinijan", null, "composite", "mains"],
  ["IQ", "tashreeb", "Tashreeb", "تشريب", ["Tashrib", "Iraqi bread and meat stew"], ["تشريب عراقي"], "family.tashreeb", null, "composite", "mains"],
  ["IQ", "pacha", "Pacha", "باجة", ["Pacha Iraqi", "Khash"], ["باجة عراقية"], "family.pacha", null, "composite", "mains"],
  ["IQ", "samoon", "Samoon", "صمون", ["Samoun", "Iraqi bread rolls"], ["صمون عراقي"], "family.samoon", null, "composite", "breads_pastries"],
  ["IQ", "kleicha", "Kleicha", "كليجة", ["Kleicheh", "Iraqi date cookies"], ["كليجة عراقية"], "family.kleicha", null, "composite", "desserts"],
  ["IQ", "tbeet", "Tbeet", "تبيت", ["Tibbet", "Iraqi stuffed chicken and rice"], ["تبيت"], "family.tbeet", null, "composite", "mains"],
  ["IQ", "gus", "Gas", "قص", ["Gus", "Iraqi grilled meat sandwich"], ["قص عراقي"], "family.gus", null, "composite", "street_food"],

  // Maghreb
  ["MA", "couscous", "Couscous", "كسكس", ["Couscous royal", "Seven vegetable couscous"], ["كسكس مغربي"], "family.couscous", null, "composite", "mains"],
  ["MA", "tajine", "Tajine", "طاجين", ["Tagine", "Moroccan tagine"], ["طاجين مغربي"], "family.tajine", null, "composite", "stew"],
  ["MA", "harira", "Harira", "حريرة", ["Harira soup", "Moroccan harira"], ["حريرة مغربية"], "family.harira", null, "composite", "stew"],
  ["MA", "bastilla", "Bastilla", "بسطيلة", ["Pastilla", "Moroccan pigeon pie"], ["بسطيلة مغربية"], "family.bastilla", null, "composite", "mains"],
  ["MA", "rfissa", "Rfissa", "رفيسة", ["Rfissa chicken", "Trid with fenugreek"], ["رفيسة"], "family.rfissa", null, "composite", "mains"],
  ["MA", "tanjia", "Tanjia", "طنجية", ["Tangia", "Marrakech tanjia"], ["طنجية مراكشية"], "family.tanjia", null, "composite", "mains"],
  ["MA", "msemen", "Msemen", "مسمن", ["M'semen", "Rghaif"], ["مسمن مغربي"], "family.msemen", null, "composite", "breads_pastries"],
  ["MA", "meloui", "Meloui", "ملوي", ["Mloui", "Melwi"], ["ملوي"], "family.msemen", "dish.ma.msemen", "composite", "breads_pastries"],
  ["MA", "baghrir", "Baghrir", "بغرير", ["Baghrir", "Thousand-hole pancake"], ["بغرير"], "family.baghrir", null, "composite", "breakfast"],
  ["MA", "harcha", "Harcha", "حرشة", ["Harcha semolina bread", "Harcha"], ["حرشة"], "family.harcha", null, "composite", "breakfast"],
  ["MA", "zaalouk", "Zaalouk", "زعلوك", ["Zalouk", "Eggplant zaalouk"], ["زعلوك"], "family.zaalouk", null, "composite", "dips"],
  ["MA", "chermoula", "Chermoula", "شرمولة", ["Charmoula", "Moroccan marinade"], ["شرمولة"], "family.chermoula", null, "composite", "sauces"],
  ["MA", "merguez", "Merguez", "مرقاز", ["Merguez sausage", "Mirguez"], ["مرقاز"], "family.merguez", null, "composite", "grills"],
  ["MA", "makroudh", "Makroudh", "مقروض", ["Makrout", "Date semolina diamond"], ["مقروض"], "family.makroudh", null, "composite", "desserts"],
  ["MA", "sfenj", "Sfenj", "سفنج", ["Sfenj", "Moroccan doughnut"], ["سفنج مغربي"], "family.sfenj", null, "composite", "desserts"],
  ["MA", "chebakia", "Chebakia", "شباكية", ["Chebakia", "Sesame honey cookie"], ["شباكية"], "family.chebakia", null, "composite", "desserts"],
  ["MA", "sellou", "Sellou", "سلّو", ["Sellou", "Sfouf"], ["سلو"], "family.sellou", null, "composite", "desserts"],
  ["MA", "kaab-el-ghazal", "Kaab El Ghazal", "كعب الغزال", ["Cornes de gazelle", "Gazelle horns"], ["كعب الغزال"], "family.kaab-el-ghazal", null, "composite", "desserts"],
  ["MA", "loubia", "Loubia", "لوبيا", ["Moroccan white bean stew", "Loubia"], ["لوبيا مغربية"], "family.loubia", null, "composite", "stew"],
  ["MA", "kefta-tagine", "Kefta Tagine", "كفتة طاجين", ["Kefta tagine with eggs", "Meatball tagine"], ["كفتة بالطاجين"], "family.kefta-tagine", null, "composite", "mains"],
  ["DZ", "rechta", "Rechta", "رشتة", ["Rechta", "Algerian noodles with chicken"], ["رشتة جزائرية"], "family.rechta", null, "composite", "mains"],
  ["DZ", "chakhchoukha", "Chakhchoukha", "شخشوخة", ["Chakhchoukha", "Algerian torn bread stew"], ["شخشوخة"], "family.chakhchoukha", null, "composite", "mains"],
  ["DZ", "matlouh", "Matlouh", "مطلوع", ["Matlouh bread", "Algerian semolina bread"], ["مطلوع"], "family.matlouh", null, "composite", "breads_pastries"],
  ["DZ", "kalinti", "Kalinti", "كالينتي", ["Karantika", "Algerian chickpea flan"], ["كالينتي"], "family.kalinti", null, "composite", "street_food"],
  ["DZ", "taktouka", "Taktouka", "تكتوكة", ["Taktouka", "Algerian pepper salad"], ["تكتوكة جزائرية"], "family.zaalouk", "dish.ma.zaalouk", "composite", "salads"],
  ["TN", "lablabi", "Lablabi", "لبلابي", ["Lablaby", "Tunisian chickpea soup"], ["لبلابي"], "family.lablabi", null, "composite", "breakfast"],
  ["TN", "brik", "Brik", "بريك", ["Brik à l'oeuf", "Tunisian egg pastry"], ["بريك تونسي"], "family.brik", null, "composite", "street_food"],
  ["TN", "ojja", "Ojja", "عجة", ["Ojja", "Tunisian tomato pepper eggs"], ["عجة تونسية"], "family.ojja", null, "composite", "breakfast"],
  ["TN", "msoki", "Msoki", "مسقي", ["Msoki", "Tunisian spring stew"], ["مسقي"], "family.msoki", null, "composite", "stew"],

  // Sudan
  ["SD", "kisra", "Kisra", "كسرة", ["Kisra", "Sudanese sorghum flatbread"], ["كسرة سودانية"], "family.kisra", null, "composite", "breads_pastries"],
  ["SD", "asida", "Asida", "عصيدة", ["Asida", "Sudanese porridge"], ["عصيدة"], "family.asida", null, "composite", "mains"],
  ["SD", "mullah", "Mullah", "ملاح", ["Mullah", "Sudanese okra stew"], ["ملاح سوداني"], "family.mullah", null, "composite", "stew"],
  ["SD", "waika", "Waika", "وايكا", ["Waika", "Sudanese okra and meat stew"], ["وايكا"], "family.waika", null, "composite", "stew"],
  ["SD", "gorrasa", "Gorrasa", "قراصة", ["Gurasa", "Sudanese wheat flatbread"], ["قراصة"], "family.gorrasa", null, "composite", "breads_pastries"],
  ["SD", "madida", "Madida", "مديدة", ["Madida", "Sudanese sweet porridge"], ["مديدة"], "family.madida", null, "composite", "desserts"],
  ["SD", "kajaik", "Kajaik", "كجيك", ["Kajaik", "Sudanese dried fish stew"], ["كجيك"], "family.kajaik", null, "composite", "stew"],
  ["SD", "jabana", "Jabana", "جبنة", ["Jabana coffee", "Sudanese coffee"], ["جبنة سودانية"], "family.jabana", null, "single", "beverages"],
  ["SD", "karkadeh", "Karkadeh", "كركديه", ["Karkade", "Hibiscus tea"], ["كركديه"], "family.karkadeh", null, "single", "beverages"],
  ["SD", "tamiya-sudani", "Sudanese Tamiya", "طعمية سودانية", ["Sudanese taameya", "Tamiya"], ["طعمية سودانية"], "family.falafel", "dish.egypt.taameya", "composite", "street_food"],

  // Iran / Persia
  ["IR", "chelow-kabab", "Chelow Kabab", "چلوکباب", ["Chelow kabab", "Persian rice and kebab"], ["چلو کباب"], "family.chelow-kabab", null, "composite", "mains"],
  ["IR", "ghormeh-sabzi", "Ghormeh Sabzi", "قورمه سبزی", ["Ghormeh sabzi", "Persian herb stew"], ["قورمه سبزی"], "family.ghormeh-sabzi", null, "composite", "stew"],
  ["IR", "gheymeh", "Gheymeh", "قیمه", ["Gheimeh", "Persian split pea stew"], ["قیمه"], "family.gheymeh", null, "composite", "stew"],
  ["IR", "fesenjan", "Fesenjan", "فسنجان", ["Fesenjoon", "Walnut pomegranate stew"], ["فسنجان"], "family.fesenjan", null, "composite", "stew"],
  ["IR", "ash-reshteh", "Ash Reshteh", "آش رشته", ["Ash reshteh", "Persian noodle soup"], ["آش رشته"], "family.ash-reshteh", null, "composite", "stew"],
  ["IR", "tahdig", "Tahdig", "ته دیگ", ["Tahdig", "Persian crispy rice"], ["ته دیگ"], "family.tahdig", null, "composite", "mains"],
  ["IR", "zereshk-polo", "Zereshk Polo", "زرشک پلو", ["Zereshk polo", "Barberry rice"], ["زرشک پلو"], "family.zereshk-polo", null, "composite", "mains"],
  ["IR", "baghali-polo", "Baghali Polo", "باقالی پلو", ["Baghali polo", "Dill and fava rice"], ["باقالی پلو"], "family.baghali-polo", null, "composite", "mains"],
  ["IR", "shirazi-salad", "Shirazi Salad", "سالاد شیرازی", ["Shirazi salad", "Persian cucumber tomato salad"], ["سالاد شیرازی"], "family.shirazi-salad", null, "composite", "salads"],
  ["IR", "sangak", "Sangak", "سنگک", ["Sangak bread", "Persian stone-baked bread"], ["سنگک"], "family.sangak", null, "composite", "breads_pastries"],
  ["IR", "barbari", "Barbari", "بربری", ["Barbari bread", "Persian flatbread"], ["نان بربری"], "family.barbari", null, "composite", "breads_pastries"],
  ["IR", "doogh", "Doogh", "دوغ", ["Doogh", "Persian yogurt drink"], ["دوغ"], "family.doogh", null, "single", "beverages"],
  ["IR", "kuku-sabzi", "Kuku Sabzi", "کوکو سبزی", ["Kuku sabzi", "Persian herb omelette"], ["کوکو سبزی"], "family.kuku", null, "composite", "breakfast"],
  ["IR", "mirza-ghasemi", "Mirza Ghasemi", "میرزا قاسمی", ["Mirza ghasemi", "Persian smoked eggplant"], ["میرزا قاسمی"], "family.mirza-ghasemi", null, "composite", "dips"],

  // Turkey
  ["TR", "doner", "Doner", "دُنر", ["Döner kebab", "Doner kebab"], ["دونر كباب"], "family.doner", null, "composite", "street_food"],
  ["TR", "iskender", "Iskender", "إسكندر كباب", ["Iskender kebab", "Bursa iskender"], ["اسكندر كباب"], "family.iskender", null, "composite", "mains"],
  ["TR", "lahmacun-turkish", "Lahmacun", "لحماجون", ["Lahmacun", "Turkish meat flatbread"], ["لحماجون"], "family.lahm-bi-ajein", "dish.levant.lahm-bi-ajein", "composite", "street_food"],
  ["TR", "pide", "Pide", "بياضة", ["Turkish pide", "Pide bread"], ["بيضة تركية"], "family.pide", null, "composite", "breads_pastries"],
  ["TR", "menemen", "Menemen", "منمن", ["Menemen", "Turkish scrambled eggs with tomato"], ["منمن"], "family.menemen", null, "composite", "breakfast"],
  ["TR", "borek", "Borek", "بوريك", ["Börek", "Turkish borek"], ["بوريك تركي"], "family.borek", null, "composite", "breads_pastries"],
  ["TR", "simit", "Simit", "سميط", ["Simit", "Turkish sesame ring bread"], ["سميط تركي"], "family.simit", null, "composite", "breads_pastries"],
  ["TR", "turkish-coffee", "Turkish Coffee", "قهوة تركية", ["Turkish coffee", "Kahve"], ["قهوة تركية"], "family.turkish-coffee", null, "single", "beverages"],
  ["KURD", "kurdish-dolma", "Kurdish Dolma", "دولمة كردية", ["Kurdish dolma", "Dolma kurdi"], ["دولمة كردية"], "family.iraqi-dolma", "dish.iq.iraqi-dolma", "composite", "stuffed_vegetables"],
];

const slugToKey = new Map();
for (const [region, slug] of DISHES) {
  const key = `dish.${region.toLowerCase()}.${slug}`;
  if (slugToKey.has(`${region.toLowerCase()}.${slug}`)) throw new Error(`duplicate slug ${region}.${slug}`);
  slugToKey.set(`${region.toLowerCase()}.${slug}`, key);
}

function resolveKey(ref) {
  if (!ref) return null;
  if (ref.startsWith("dish.")) return ref;
  const key = slugToKey.get(ref.toLowerCase());
  if (!key) throw new Error(`unknown variant_of ${ref}`);
  return key;
}

function envelopeFor(entry) {
  const [region, slug, en, ar, aliasesEn, aliasesAr, family, variantOf, dishType, category] = entry;
  const canonicalKey = slugToKey.get(`${region.toLowerCase()}.${slug}`);
  const regions = R[region];
  const translations = {
    en: { canonical_name: en, aliases: aliasesEn, cooking_notes: `Category: ${category}.`, translation_status: "verified" },
    ar: { canonical_name: ar, aliases: aliasesAr, cooking_notes: `الفئة: ${category}.`, translation_status: "verified" },
  };
  const catalogEntry = {
    id: slug,
    canonical_key: canonicalKey,
    dish_family_key: family,
    variant_of: resolveKey(variantOf),
    dish_type: dishType,
    regions,
    translations,
  };
  return {
    schema_version: "2.2",
    mode: "discover_catalog",
    usda_release_version: { ...USDA_RELEASE },
    missing_micronutrient_policy: "propagate_null_partial",
    payload: {
      catalog_entries: [catalogEntry],
      locale_priority: ["en", "ar"],
      required_locales: ["en", "ar"],
      optional_locales: [],
      id: slug,
      canonical_key: canonicalKey,
      dish_family_key: family,
      variant_of: catalogEntry.variant_of,
      dish_type: dishType,
      regions,
      translations,
      boiling_water_excluded: true,
      batch: {
        raw_or_input_batch_grams: 0,
        cooked_batch_grams: 0,
        default_serving_grams: 0,
        dominant_yield_type: "mixed",
        serving_units: [],
      },
      components: [],
      decomposed_sub_recipes: [],
    },
    audit: {
      run_meta: {
        prompt_version: "2.2",
        model_id: "catalog-builder",
        input_hash: canonicalKey,
        retry_count: 0,
      },
      storage_plan: { ...STORAGE_PLAN, tables_affected: [...STORAGE_PLAN.tables_affected] },
      sources: [],
      resource_usage: { direct_search_queries: 0, chromium_install_invoked: false, chromium_pages_loaded: 0 },
      recipe_variance: null,
      migration_meta: null,
      dedup_decisions: [],
      blocking_question: null,
      validation_checks: emptyValidation(),
    },
  };
}

const outDir = path.resolve("dish-pipeline-data/batches");
fs.mkdirSync(outDir, { recursive: true });
const items = DISHES.map((entry, index) => ({
  item_id: `${entry[0]}-${entry[1]}`,
  require_sources: false,
  envelope: envelopeFor(entry),
}));
const batchSize = 50;
const files = [];
for (let i = 0; i < items.length; i += batchSize) {
  const chunk = items.slice(i, i + batchSize);
  const name = `discover-${String(i / batchSize + 1).padStart(2, "0")}.json`;
  fs.writeFileSync(path.join(outDir, name), JSON.stringify({ mode: "discover_catalog", items: chunk }, null, 2));
  files.push({ name, count: chunk.length });
}
const regionCounts = {};
for (const entry of DISHES) regionCounts[entry[0]] = (regionCounts[entry[0]] || 0) + 1;
fs.writeFileSync(
  path.resolve("dish-pipeline-data/catalog-source.json"),
  JSON.stringify({ total: DISHES.length, regionCounts, files }, null, 2),
);
console.log(JSON.stringify({ total: DISHES.length, regionCounts, files }, null, 2));
