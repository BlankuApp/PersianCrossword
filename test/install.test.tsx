// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { InstallAppButton } from "../app/components/InstallAppButton";

const button = () => screen.queryByRole("button", { name: "نصب برنامه" });
const useAgent = (agent: string) => vi.spyOn(navigator, "userAgent", "get").mockReturnValue(agent);

function offerInstall() {
  const prompt = vi.fn(async () => ({}));
  const event = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), { prompt });
  act(() => void window.dispatchEvent(event));
  return { prompt, event };
}

describe("InstallAppButton", () => {
  afterEach(() => {
    act(() => void window.dispatchEvent(new Event("appinstalled")));
    Reflect.deleteProperty(navigator, "standalone");
    vi.restoreAllMocks();
  });

  it("appears when the browser can install, and asks once", async () => {
    render(<InstallAppButton />);
    expect(button()).toBeNull();
    const { prompt, event } = offerInstall();
    expect(event.defaultPrevented).toBe(true);
    await userEvent.click(button()!);
    expect(prompt).toHaveBeenCalledOnce();
    expect(button()).toBeNull();
  });

  it("stays hidden on Android, which has the Google Play app", () => {
    useAgent("Mozilla/5.0 (Linux; Android 15) Chrome/140 Mobile");
    render(<InstallAppButton />);
    offerInstall();
    expect(button()).toBeNull();
  });

  it("shows the steps on an iPhone, unless it is already installed", async () => {
    useAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1");
    const { unmount } = render(<InstallAppButton />);
    await userEvent.click(button()!);
    expect(screen.getByRole("dialog", { name: "نصب روی آیفون و آیپد" })).toHaveTextContent("Add to Home Screen");
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();

    unmount();
    Object.defineProperty(navigator, "standalone", { value: true, configurable: true });
    render(<InstallAppButton />);
    expect(button()).toBeNull();
  });
});
