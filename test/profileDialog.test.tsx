// @vitest-environment jsdom

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const syncNow = vi.hoisted(() => vi.fn());
vi.mock("../app/AuthContext", () => ({ useAuth: () => ({ syncNow }) }));

import { ProfileDialog } from "../app/components/ProfileDialog";
import { loadProfile, resetProfile, saveProfile } from "../app/profile";

const onClose = vi.fn();
const save = () => screen.getByRole("button", { name: "ذخیره" });
const nameInput = () => screen.getByRole("textbox", { name: "نام" });

beforeEach(() => {
  window.localStorage.clear();
  resetProfile();
  saveProfile({
    name: "پنگوئن خوش‌تیپ ۴۱", emoji: "🐧", owner: null, hidden: false, editedAt: 0,
    dirty: false, adopting: false, cardSeen: false, mergedFrom: [],
  });
  syncNow.mockReset();
  onClose.mockReset();
  render(<ProfileDialog onClose={onClose} />);
});

describe("ProfileDialog", () => {
  it("saves a typed name with the emoji it had", async () => {
    expect(screen.getByRole("dialog", { name: "نام شما" })).toHaveTextContent("🐧");
    expect(nameInput()).toHaveValue("پنگوئن خوش‌تیپ ۴۱");
    await userEvent.clear(nameInput());
    await userEvent.type(nameInput(), "  سارا ");
    await userEvent.click(save());
    expect(loadProfile()).toMatchObject({ name: "سارا", emoji: "🐧", dirty: true, hidden: false });
    expect(syncNow).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("suggests another name but stores it only when saved", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    await userEvent.click(screen.getByRole("button", { name: "یک نام دیگر" }));
    expect(nameInput()).toHaveValue("هندوانهٔ متفکر");
    expect(screen.getByRole("radio", { name: "هندوانهٔ" })).toBeChecked();
    expect(loadProfile().name).toBe("پنگوئن خوش‌تیپ ۴۱");
    await userEvent.click(save());
    expect(loadProfile()).toMatchObject({ name: "هندوانهٔ متفکر", emoji: "🍉" });
    vi.restoreAllMocks();
  });

  it("changes the emoji without touching the name", async () => {
    await userEvent.click(screen.getByRole("radio", { name: "گربهٔ" }));
    expect(nameInput()).toHaveValue("پنگوئن خوش‌تیپ ۴۱");
    await userEvent.click(save());
    expect(loadProfile()).toMatchObject({ name: "پنگوئن خوش‌تیپ ۴۱", emoji: "🐱" });
  });

  it("lets the player stay out of public lists", async () => {
    const checkbox = screen.getByRole("checkbox", { name: "مرا در فهرست‌های عمومی نشان نده" });
    expect(checkbox).toHaveAccessibleDescription("چند ساعت طول می‌کشد تا از فهرست‌ها حذف شوید.");
    await userEvent.click(checkbox);
    await userEvent.click(save());
    expect(loadProfile().hidden).toBe(true);
  });

  it("explains a refused name and stays open", async () => {
    await userEvent.clear(nameInput());
    await userEvent.type(nameInput(), "a@b.com{Enter}");
    expect(screen.getByRole("alert")).toHaveTextContent("ایمیل یا شمارهٔ تلفن را به‌جای نام ننویسید");
    expect(nameInput()).toHaveAccessibleDescription(/ایمیل یا شمارهٔ تلفن/);
    expect(onClose).not.toHaveBeenCalled();
    expect(loadProfile().dirty).toBe(false);
  });

  it.each(["انصراف", "Escape"])("changes nothing on %s", async (how) => {
    await userEvent.type(nameInput(), "الف");
    if (how === "Escape") await userEvent.keyboard("{Escape}");
    else await userEvent.click(screen.getByRole("button", { name: how }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(loadProfile()).toMatchObject({ name: "پنگوئن خوش‌تیپ ۴۱", dirty: false });
  });
});
