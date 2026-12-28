import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import AdBannerSection from "./AdBannerSection";

function heading(title) {
  render(<MemoryRouter><AdBannerSection banners={[{ id: "banner", title }]} /></MemoryRouter>);
  return screen.getByRole("heading");
}

test("ordinary titles still emphasize the last word", () => {
  const title = heading("Makeup at Home");
  expect(title.textContent).toBe("Makeup at Home");
  expect(title.querySelector("em").textContent).toBe("Home");
});

test("only plain emphasis is rendered as markup in CMS titles", () => {
  const title = heading("Try <em>bridal</em> & <em>party</em> <img src='example'>");
  expect(title.querySelectorAll("em")).toHaveLength(2);
  expect(title.querySelector("img")).toBeNull();
  expect(title.textContent).toBe("Try bridal & party <img src='example'>");
});
