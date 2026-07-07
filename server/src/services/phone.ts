const E164_REGEX = /^\+[1-9]\d{7,14}$/;

export const normalizePhoneNumber = (value: string): string => {
  const trimmed = value.trim().replace(/[\s()-]/g, "");

  if (!trimmed.startsWith("+")) {
    throw new Error("Phone number must be in international format");
  }

  if (!E164_REGEX.test(trimmed)) {
    throw new Error("Phone number must be a valid international number");
  }

  return trimmed;
};

export const isValidInternationalPhoneNumber = (value: string): boolean => {
  try {
    normalizePhoneNumber(value);
    return true;
  } catch {
    return false;
  }
};
