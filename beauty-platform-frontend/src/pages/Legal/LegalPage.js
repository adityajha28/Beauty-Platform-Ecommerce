import { Link, NavLink } from "react-router-dom";
import Navbar from "../../components/Navbar/Navbar";
import BottomNav from "../../components/BottomNav/BottomNav";
import terms from "./terms";
import privacy from "./privacy";
import "./LegalPage.css";

export default function LegalPage({ type }) {
  const { title, date, intro, sections } = type === "terms" ? terms : privacy;
  return (
    <>
      <title>{title}</title>
      <Navbar />
      <main className="legal-page">
        <div className="legal-heading">
          <nav aria-label="Legal documents">
            <NavLink to="/terms">Terms of Service</NavLink>
            <NavLink to="/privacy">Privacy Policy</NavLink>
          </nav>
          <h1>{title}</h1>
          <strong>{date}</strong>
        </div>
        <div className="legal-layout">
          <nav aria-label="On this page">
            <strong>On this page</strong>
            {sections.map(({ title }, i) => (
              <Link key={title} to={'#section-' + (i + 1)}>{title}</Link>
            ))}
            <button type="button" onClick={() => window.print()}>Print or save PDF</button>
          </nav>
          <article>
            <div className="legal-intro">{intro}</div>
            {sections.map(({ title, content }, i) => (
              <section key={title} id={'section-' + (i + 1)}>
                <h2>{title}</h2>
                {content}
              </section>
            ))}
          </article>
        </div>
      </main>
      <BottomNav />
    </>
  );
}
