// What each fabric catalog is like, for the fabric picker and the assistant: the store's own words plus general facts about the fabric type.
import type { Lang } from "../i18n/text";

export interface FabricInfo {
  // The kind of fabric, e.g. "Boucle".
  type: string;
  // How it looks and feels.
  feel: string;
  // How to look after it.
  care: string;
  // Who it suits.
  suits: string;
}

const INFO: Record<string, Record<Lang, FabricInfo>> = {
  flamingo: {
    he: {
      type: "בד חלק ורחיץ",
      feel: "בד חלק ונעים במגע, עם מראה נקי ואחיד.",
      care: "רחיץ וקל לניקוי: מנקים אותו במטלית לחה או במגבון לח, ואת רוב הכתמים אפשר להוריד עם מעט סבון עדין.",
      suits: "מתאים למשפחות עם ילדים ולשימוש יומיומי, למי שרוצה ספה שקל לשמור עליה נקייה.",
    },
    en: {
      type: "Smooth, washable fabric",
      feel: "A smooth fabric that is pleasant to the touch, with a clean, even look.",
      care: "Washable and easy to clean: wipe it with a damp cloth or a wet wipe, and most stains come off with a little mild soap.",
      suits: "Suits families with children and everyday use, for anyone who wants a sofa that is easy to keep clean.",
    },
  },
  rado: {
    he: {
      type: "בד בוקלה",
      feel: "בוקלה הוא בד עם לולאות חוט קטנות שיוצרות מרקם מתולתל, רך וחמים, במראה עכשווי.",
      care: "פחות קל לניקוי מבד חלק, כי לכלוך נתפס בין הלולאות. מומלץ לשאוב באופן קבוע ולטפל בכתם מיד, בטפיחה עדינה ולא בשפשוף.",
      suits: "מתאים למי שאוהב מגע נעים ומראה מעוצב. ציפורניים של חיות מחמד עלולות למשוך את הלולאות.",
    },
    en: {
      type: "Boucle",
      feel: "Boucle is a fabric of small looped yarns that give it a curly, soft and warm texture with a modern look.",
      care: "Harder to clean than a smooth fabric, because dirt catches between the loops. Vacuum it regularly and treat a stain at once, blotting gently rather than rubbing.",
      suits: "Suits anyone who loves a soft touch and a designed look. Pet claws can pull the loops.",
    },
  },
  dallas: {
    he: {
      type: "בד רך עם מרקם",
      feel: "בד רך ונעים במגע, עם שערות קצרות ומרקם גלי עדין שנותן לו מראה חם ועשיר.",
      care: "שואבים מדי פעם עם מברשת רכה כדי לשמור על המרקם. כתם מנקים בטפיחה עם מטלית לחה, בלי לשפשף.",
      suits: "מתאים למי שמחפש ספה רכה ונעימה במיוחד, עם מראה חמים לסלון.",
    },
    en: {
      type: "Soft textured fabric",
      feel: "A soft fabric that is pleasant to the touch, with short fibres and a gentle wavy texture that gives it a warm, rich look.",
      care: "Vacuum now and then with a soft brush to keep the texture. Blot a stain with a damp cloth, without rubbing.",
      suits: "Suits anyone looking for an especially soft, comfortable sofa with a warm look in the living room.",
    },
  },
  reef: {
    he: {
      type: "בד אריג",
      feel: "בד ארוג עם מרקם עדין שרואים ומרגישים, במראה טבעי ונעים.",
      care: "שאיבה קבועה מונעת הצטברות אבק בין החוטים. כתם מנקים בטפיחה עם מטלית לחה, בלי לשפשף.",
      suits: "מתאים לשימוש יומיומי ולמי שאוהב מראה טבעי ושקט.",
    },
    en: {
      type: "Woven fabric",
      feel: "A woven fabric with a fine texture you can see and feel, and a natural, pleasant look.",
      care: "Regular vacuuming keeps dust from settling between the threads. Blot a stain with a damp cloth, without rubbing.",
      suits: "Suits everyday use and anyone who likes a natural, calm look.",
    },
  },
  dream: {
    he: {
      type: "בד קטיפה",
      feel: "קטיפה רכה עם סיבים קצרים וצפופים, שנותנת ברק עדין וצבע עשיר ועמוק.",
      care: "שואבים עם מברשת רכה. הגוון משתנה מעט לפי כיוון הסיבים, וסימני ישיבה מתיישרים בהברשה עדינה. כתם מנקים בטפיחה, בלי לשפשף.",
      suits: "מתאים למי שמחפש מראה יוקרתי ומגע רך במיוחד.",
    },
    en: {
      type: "Velvet",
      feel: "Soft velvet with short, dense fibres that give a gentle sheen and a rich, deep colour.",
      care: "Vacuum with a soft brush. The shade changes a little with the direction of the fibres, and seat marks smooth out with gentle brushing. Blot a stain, without rubbing.",
      suits: "Suits anyone looking for a luxurious look and an especially soft touch.",
    },
  },
};

// What a catalog's fabric is like, or null for a catalog without a description.
export const fabricInfo = (catalogId: string, lang: Lang): FabricInfo | null => INFO[catalogId]?.[lang] ?? null;
