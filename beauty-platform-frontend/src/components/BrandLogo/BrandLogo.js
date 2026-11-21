import { Link } from "react-router-dom";
import {
  BRAND_NAME,
  orayaLogoMark,
} from "../../constants/brand";
import "./BrandLogo.css";

export default function BrandLogo({
  to = "/",
  className = "",
  size = "md",
  onClick,
}) {
  const content = (
      <img
        src={orayaLogoMark}
        alt={BRAND_NAME}
        className={`brand-logo-img brand-logo-img--${size}`}
        width="256"
        height="256"
        decoding="async"
      />
  );

  if (to) {
    return (
      <Link to={to} className={`brand-logo ${className}`} onClick={onClick} aria-label={`${BRAND_NAME} home`}>
        {content}
      </Link>
    );
  }

  return (
    <div
      className={`brand-logo ${className}`}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onClick(e);
              }
            }
          : undefined
      }
    >
      {content}
    </div>
  );
}
