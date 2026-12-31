// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup, act } from "@testing-library/react";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));
import { Shell, Toggle, Badge, useTr } from "@/components/ui";
import Inspector from "@/components/Inspector";
import TimeControl from "@/components/TimeControl";
import { cityEvents, cityFeatures } from "@/lib/data";

afterEach(cleanup);

function Probe() { const { tr } = useTr(); return <p>{tr("Hello", "Halo")}</p>; }

describe("interface", () => {
  it("switches between English and Indonesian", async () => {
    render(<Shell><Probe /></Shell>);
    expect(screen.getByText("Hello")).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "ID" })); });
    expect(screen.getByText("Halo")).toBeTruthy();
    expect(document.documentElement.lang).toBe("id");
  });
  it("Toggle exposes its state to assistive technology", () => {
    const on = vi.fn();
    render(<Toggle label="m" value="a" onChange={on} options={[["a", "A"], ["b", "B"]]} />);
    expect(screen.getByRole("button", { name: "A" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "B" }));
    expect(on).toHaveBeenCalledWith("b");
  });
  it("evidence badges carry a letter and a label, not only a colour", () => {
    render(<Badge e="E" />);
    expect(screen.getByText("E")).toBeTruthy();
    expect(screen.getByText(/Speculative future/)).toBeTruthy();
  });
  it("Inspector shows evidence and linked sources", () => {
    const f = cityFeatures("semarang").find((x) => x.id === "sem-lawang-sewu")!;
    render(<Inspector feature={f} year={1950} />);
    expect(screen.getByTestId("inspector").textContent).toContain("Lawang Sewu");
    expect(screen.getAllByRole("link").length).toBeGreaterThan(0);
  });
  it("TimeControl reports year changes", () => {
    const on = vi.fn();
    render(<TimeControl year={1900} onChange={on} events={cityEvents("semarang")} features={cityFeatures("semarang")} />);
    fireEvent.change(screen.getAllByRole("slider")[0], { target: { value: "1920" } });
    expect(on).toHaveBeenCalledWith(1920);
  });
});
