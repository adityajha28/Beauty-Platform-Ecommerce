import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import LegalPage from "./LegalPage";

jest.mock("../../components/Navbar/Navbar", () => () => null);
jest.mock("../../components/BottomNav/BottomNav", () => () => null);

test.each([
  ["terms", "Terms of Service", /single deduction of up to ₹100/],
  ["privacy", "Privacy Policy", /We exclude your account phone and email/],
])("%s has complete section navigation and support contacts", (type, title, detail) => {
  render(<MemoryRouter initialEntries={["/" + type]}><LegalPage type={type} /></MemoryRouter>);
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(title);
  const nav = screen.getByRole("navigation", { name: "On this page" });
  const links = within(nav).getAllByRole("link");
  expect(links).toHaveLength(10);
  links.forEach(link => {
    const section = document.getElementById(link.hash.slice(1));
    expect(within(section).getByRole("heading")).toHaveTextContent(link.textContent);
  });
  expect(screen.getByText(detail)).toBeInTheDocument();
  const article = screen.getByRole("article");
  expect(article).toHaveTextContent("Rahul Prakash Takwat, Manager, Oraya Beauty The Home Salon");
  expect(article).toHaveTextContent("Plot No. 288, JayDurga Society, Ashirwaadnagar, Nagpur, Maharashtra 440030");
  expect(within(article).getByRole("link", { name: "WhatsApp" }))
    .toHaveAttribute("href", "https://wa.me/919272473557");
  if (type === "terms") expect(article).toHaveTextContent("₹250 refund plus ₹100 in compensation");
  expect(screen.getAllByRole("link", { name: "support@orayabeauty.in" })[0])
    .toHaveAttribute("href", "mailto:support@orayabeauty.in");
});
