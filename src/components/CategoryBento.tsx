import { CATEGORIES, productById, productsIn, type CategoryId } from "../data/catalog";
import { useShop } from "../state/ShopContext";
import { href } from "../lib/routes";

// Tiles that show a product the store picked (3-seat Camila) instead of the category's first one,
// and which part of its photo stays in view when the tile crops it.
const COVERS: Partial<Record<CategoryId, { product: number; position: string }>> = {
  sofas: { product: 1686, position: "50% 72%" },
};

// Collections as a bento grid: the first tile is the largest.
export function CategoryBento() {
  const { t, lang } = useShop();

  return (
    <div className="bento">
      {CATEGORIES.map((category) => {
        const products = productsIn(category.id);
        const cover = COVERS[category.id];
        const picked = cover && productById(cover.product);
        return (
          <a className="bento-tile" href={href(category.id)} key={category.id}>
            <img src={(picked ?? products[0]).image} style={picked && { objectPosition: cover.position }} alt="" loading="lazy" />
            <span className="bento-label">
              <b>{category[lang]}</b>
              <small>{products.length} {t.models}</small>
            </span>
          </a>
        );
      })}
    </div>
  );
}
