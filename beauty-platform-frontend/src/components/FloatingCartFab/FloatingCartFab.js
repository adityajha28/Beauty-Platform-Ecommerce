import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { FiShoppingBag, FiChevronRight } from 'react-icons/fi';
import './FloatingCartFab.css';

export default function FloatingCartFab({ itemCount, previewImage, subtotal, savings, onClick, label = 'View cart' }) {
  const reduce = useReducedMotion();
  return <AnimatePresence>{itemCount > 0 && <motion.div className="cart-dock"
    initial={reduce ? false : { opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}
    exit={{ opacity: 0 }} transition={{ duration: reduce ? 0 : .2 }}>
    <button className="cart-dock-button" type="button" onClick={onClick}>
      <span className="cart-dock-thumb">{previewImage ? <img src={previewImage} alt="" /> : <FiShoppingBag aria-hidden="true" />}</span>
      <span className="cart-dock-summary"><strong>₹{subtotal.toLocaleString('en-IN')}</strong><small>{itemCount} {itemCount === 1 ? 'item' : 'items'}{savings > 0 && <> · You save ₹{savings.toLocaleString('en-IN')}</>}</small></span>
      <span className="cart-dock-action">{label}<FiChevronRight aria-hidden="true" /></span>
    </button>
  </motion.div>}</AnimatePresence>;
}
