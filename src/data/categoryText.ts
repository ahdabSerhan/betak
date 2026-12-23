// What each category page says about its products, and the questions customers ask about them,
// for visitors and for search engines. Only facts the site states elsewhere (product pages, fabric
// catalogs, shipping policy, cart options). No "custom-made" or "AI" wording (the store asked).
import type { Lang } from "../i18n/text";

export interface CategoryText {
  title: string;
  paragraphs: string[];
  faq: [question: string, answer: string][];
}

const DELIVERY_HE: [string, string] = ["יש משלוח לכל הארץ?", "כן, אנחנו שולחים לכל הארץ. עלויות ההובלה מופיעות בעמוד של כל מוצר, והפרטים המלאים במדיניות המשלוחים."];
const DELIVERY_EN: [string, string] = ["Do you deliver across Israel?", "Yes, we deliver across the country. Delivery costs are shown on each product's page, and the full details are in our shipping policy."];
const PAYMENT_HE: [string, string] = ["אפשר לשלם בתשלומים?", "כן, בתשלום בכרטיס אשראי באתר אפשר לפרוס עד 10 תשלומים ללא ריבית."];
const PAYMENT_EN: [string, string] = ["Can I pay in instalments?", "Yes, when you pay by card on the site you can split the payment into up to 10 interest-free instalments."];
const FABRICS_HE: [string, string] = ["מאילו בדים אפשר לבחור?", "יש חמישה קטלוגי בדים: פלמינגו (בד חלק ורחיץ), רדו (בוקלה), דרים (קטיפה), ריף (בד ארוג) ודאלאס (בד רך עם מרקם). בוחרים בד וצבע בעמוד המוצר, ואת שאר הבדים אפשר לראות בוואטסאפ."];
const FABRICS_EN: [string, string] = ["Which fabrics can I choose?", "There are five fabric catalogs: Flamingo (smooth and washable), Rado (boucle), Dream (velvet), Reef (woven) and Dallas (soft with texture). You pick the fabric and colour on the product page, and we can show you more fabrics on WhatsApp."];

const TEXT: Record<string, Record<Lang, CategoryText>> = {
  sofas: {
    he: {
      title: "ספות לסלון של ביתאק",
      paragraphs: [
        "ספות פינתיות, ספות תלת מושביות, ספות רביצה ומערכות ישיבה, שאנחנו מייצרים בעצמנו. בכל דגם בוחרים את סוג הבד ואת הצבע, ובחלק מהדגמים אפשר גם לשנות את המידות.",
        "בספה פינתית בוחרים את צד השזלונג, את האורך ואת עומק המושב. לספות התלת מושביות אפשר להוסיף הדום תואם באותו בד.",
      ],
      faq: [
        ["אפשר להזמין ספה פינתית במידות שלי?", "כן. בעמוד של כל ספה פינתית בוחרים את האורך, את אורך השזלונג ואת הצד שלו, והמחיר מתעדכן לפי המידות שבחרתם."],
        FABRICS_HE,
        PAYMENT_HE,
        DELIVERY_HE,
      ],
    },
    en: {
      title: "Betak living room sofas",
      paragraphs: [
        "Corner sofas, three-seat sofas, lounge sofas and seating sets that we make ourselves. Every model comes in the fabric and colour you choose, and some can be made in other sizes too.",
        "On a corner sofa you choose the chaise side, the length and the seat depth. Three-seat sofas can come with a matching ottoman in the same fabric.",
      ],
      faq: [
        ["Can I order a corner sofa in my sizes?", "Yes. On each corner sofa's page you choose the length, the chaise length and its side, and the price updates to the sizes you picked."],
        FABRICS_EN,
        PAYMENT_EN,
        DELIVERY_EN,
      ],
    },
  },
  "sofa-beds": {
    he: {
      title: "ספות נפתחות למיטה",
      paragraphs: [
        "ספה לסלון ביום ומיטה לאורחים בלילה. יש ספות נפתחות למיטה, ספות דו מושביות נפתחות וכורסאות שנפתחות למיטה, לחדר עבודה, לחדר אורחים או לדירה קטנה.",
        "רוצים את הספה בבד או בצבע אחר? כתבו לנו בוואטסאפ ונבדוק את זה יחד.",
      ],
      faq: [PAYMENT_HE, DELIVERY_HE],
    },
    en: {
      title: "Sofa beds",
      paragraphs: [
        "A sofa by day and a guest bed at night. There are sofa beds, two-seat sofa beds and armchairs that open into a bed, for a study, a guest room or a small flat.",
        "Want the sofa in another fabric or colour? Message us on WhatsApp and we will look into it together.",
      ],
      faq: [PAYMENT_EN, DELIVERY_EN],
    },
  },
  armchairs: {
    he: {
      title: "כורסאות לסלון",
      paragraphs: [
        "כורסאות מעוצבות לסלון ולפינת קריאה, וכורסאות טלוויזיה נוחות לישיבה ארוכה. אפשר לבחור כורסה באותו בד ובאותו צבע של הספה, כדי שהסלון ייראה אחיד.",
      ],
      faq: [FABRICS_HE, PAYMENT_HE, DELIVERY_HE],
    },
    en: {
      title: "Living room armchairs",
      paragraphs: [
        "Designer armchairs for the living room and the reading corner, and recliners made for long evenings. You can order an armchair in the same fabric and colour as your sofa, so the room looks matched.",
      ],
      faq: [FABRICS_EN, PAYMENT_EN, DELIVERY_EN],
    },
  },
  sideboards: {
    he: {
      title: "מזנונים ושולחנות סלון",
      paragraphs: [
        "מזנונים לטלוויזיה, סטים של מזנון ושולחן סלון בעיצוב תואם, סטים של שולחנות סלון, קונסולות וקומודות. סט של מזנון ושולחן חוסך את החיפוש אחרי שני רהיטים שמתאימים זה לזה.",
      ],
      faq: [PAYMENT_HE, DELIVERY_HE],
    },
    en: {
      title: "Sideboards and coffee tables",
      paragraphs: [
        "TV sideboards, matching sideboard and coffee table sets, coffee table sets, consoles and chests of drawers. A sideboard and table set saves you hunting for two pieces that go together.",
      ],
      faq: [PAYMENT_EN, DELIVERY_EN],
    },
  },
  dining: {
    he: {
      title: "פינות אוכל וכיסאות",
      paragraphs: [
        "שולחנות אוכל, פינות אוכל שלמות עם כיסאות, וכיסאות שאפשר להזמין גם בנפרד לשולחן שכבר יש לכם.",
      ],
      faq: [PAYMENT_HE, DELIVERY_HE],
    },
    en: {
      title: "Dining sets and chairs",
      paragraphs: [
        "Dining tables, complete dining sets with chairs, and chairs you can also order on their own for the table you already have.",
      ],
      faq: [PAYMENT_EN, DELIVERY_EN],
    },
  },
  beds: {
    he: {
      title: "מיטות זוגיות והדומים",
      paragraphs: [
        "מיטות זוגיות עם ראש מיטה מרופד, שאנחנו מייצרים בעצמנו, והדומים וספסלים לחדר השינה. בכל מיטה בוחרים את מידת המזרן ואת הבד ואת הצבע.",
        "בכל המיטות יש אפשרות לארגז מצעים, שנותן מקום אחסון מתחת למזרן: בחלק מהדגמים הוא כלול, ובשאר אפשר להוסיף אותו.",
      ],
      faq: [
        ["אפשר להוסיף למיטה ארגז מצעים?", "כן. בחלק מהמיטות ארגז המצעים כבר כלול, ובשאר מוסיפים אותו בעמוד המוצר, והמחיר שלו מתווסף למחיר המיטה."],
        FABRICS_HE,
        PAYMENT_HE,
        DELIVERY_HE,
      ],
    },
    en: {
      title: "Double beds and ottomans",
      paragraphs: [
        "Double beds with upholstered headboards that we make ourselves, and ottomans and benches for the bedroom. For every bed you choose the mattress size, the fabric and the colour.",
        "Every bed can have a bedding box, which gives you storage under the mattress: some models include one, and the rest can have it added.",
      ],
      faq: [
        ["Can I add a bedding box to a bed?", "Yes. Some beds already include one, and on the rest you add it on the product page, and its price is added to the bed's."],
        FABRICS_EN,
        PAYMENT_EN,
        DELIVERY_EN,
      ],
    },
  },
  mattresses: {
    he: {
      title: "מזרונים",
      paragraphs: [
        "מזרונים במבחר מידות, מ-140×190 ועד 180×200. בעמוד של כל מזרן כתובים הגובה, סוג הבד והמבנה שלו, ובוחרים בו את המידה שמתאימה למיטה.",
      ],
      faq: [PAYMENT_HE, DELIVERY_HE],
    },
    en: {
      title: "Mattresses",
      paragraphs: [
        "Mattresses in a range of sizes, from 140×190 to 180×200. Each mattress page gives its height, cover fabric and build, and you choose the size that fits your bed there.",
      ],
      faq: [PAYMENT_EN, DELIVERY_EN],
    },
  },
  rugs: {
    he: {
      title: "שטיחים לסלון",
      paragraphs: [
        "שטיחים לסלון שמשלימים את הספה ואת שולחן הסלון. שטיח בגוון שמתאים לבד של הספה קושר את הסלון יחד.",
      ],
      faq: [PAYMENT_HE, DELIVERY_HE],
    },
    en: {
      title: "Living room rugs",
      paragraphs: [
        "Living room rugs to go with your sofa and coffee table. A rug in a shade that suits the sofa's fabric ties the room together.",
      ],
      faq: [PAYMENT_EN, DELIVERY_EN],
    },
  },
};

export const categoryText = (id: string, lang: Lang): CategoryText | undefined => TEXT[id]?.[lang];
