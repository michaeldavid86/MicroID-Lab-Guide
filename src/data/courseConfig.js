// MicroID Lab Guide — Course defaults
//
// Test ids listed here are treated as "not stocked" for every student who has
// not entered a class code or changed Course Setup on their own device.
// Instructors forking the app can set their classroom's defaults here.
// Test ids are the `id` values in tests.js. To stock everything, use [].
//
// Bio 431, Spring 2027. ON (not listed here): the four stains, catalase,
// oxidase, urease, indole, MR, VP, citrate, nitrate, H2S, motility, KIA,
// mannitol salt agar, 6.5% NaCl, novobiocin, hemolysis (blood agar),
// gelatinase, amylase (starch), MacConkey agar and thioglycollate.
// The unknown pool for the term is set by `isAssignableUnknown` in organisms.js.
export const DEFAULT_UNAVAILABLE_TESTS = [
  "coagulase",
  "dnase",
  "lipase",
  "phenylalanine",
  "glucoseFermentation",
  "lactoseFermentation",
  "sucroseFermentation",
  "mannitolFermentation",
  "maltoseFermentation",
  "arabinoseFermentation",
  "riboseFermentation",
  "raffinoseFermentation",
  "galactoseFermentation",
  "xyloseFermentation",
  "arginine",
  "lysine",
  "ornithine",
  "bileEsculin",
  "bacitracin",
  "optochin",
  "camp",
  "pyr",
  "growthIn75NaCl",
];
