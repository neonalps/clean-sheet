import { TranslationService } from "@src/app/module/i18n/translation.service";
import { Nullish } from "./types";

const characters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const charactersLength = characters.length;

export function isDefined<T>(toCheck: T | undefined | null): toCheck is NonNullable<T> {
    return toCheck !== null && toCheck !== undefined;
}

export function isNotDefined<T>(toCheck: T | undefined | null): toCheck is undefined | null  {
    return !isDefined(toCheck);
}

export function assertDefined<T>(toCheck: T, errorMessage?: string) {
    if (!isDefined(toCheck)) {
        throw new Error(errorMessage ?? `expected input to be defined but it was not`);
    }
}

export function camelToKebab(input: string): string {
  return input
    // insert a dash before uppercase letters
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    // handle consecutive uppercase (e.g. "XMLHttpRequest" → "xml-http-request")
    .replace(/([A-Z])([A-Z][a-z])/g, '$1-$2')
    .toLowerCase();
}

export function toKebab(input: string): string {
    return input
        .split(' ')
        .map(item => item.toLocaleLowerCase())
        .join('-');
}

export function hasText(toCheck: string | undefined | null): boolean {
    return isDefined(toCheck) && toCheck.trim().length > 0;
}

export function assertHasText(toCheck: string, errorMessage?: string) {
    assertDefined(toCheck, errorMessage);
    
    if (toCheck.trim().length === 0) {
        throw new Error(errorMessage ?? `expected input to have text but it did not`);
    }
}

export function uniqueArrayElements<T>(array: T[]): T[] {
    return Array.from(new Set(array));
}

export function getHtmlInputElementFromEvent(event: Event): HTMLInputElement {
    return event.target as HTMLInputElement;
}

export function generateRandomString(size: number): string {
    const result = [];
    for (let i = 0; i < size; i++ ) {
        result.push(characters.charAt(Math.floor(Math.random() * charactersLength)));
    }
    return result.join("");
}

const placeholderStart = "{t:";
const placeholderEnd = "}";
function resolveTranslationPlaceholder(input: string): Map<string, string> {
    const result: Map<string, string> = new Map();

    let remaining = input;

    while (true) {
        const nextPlaceholderPosition = remaining.indexOf(placeholderStart);
        if (nextPlaceholderPosition === -1) {
            return result;
        }

        const end = remaining.indexOf(placeholderEnd, nextPlaceholderPosition);
        if (end === -1) {
            throw new Error(`Found opening placeholder but no end placeholder`);
        }

        const translationKey = remaining.substring(nextPlaceholderPosition + placeholderStart.length, end);
        result.set(translationKey, [placeholderStart, translationKey, placeholderEnd].join(''));

        remaining = remaining.substring(end);
    }
}

export function processTranslationPlaceholders(input: string, translationService: TranslationService): string {
    const translationPlaceholders = resolveTranslationPlaceholder(input);
    let result = input;
    for (const [translationKey, placeholder] of translationPlaceholders.entries()) {
        result = result.replaceAll(placeholder, translationService.translate(translationKey));
    }
    return result;
}

export function parseDisplayableColour(potentialColour: Nullish<string>): string | null {
    if (isNotDefined(potentialColour) || !potentialColour.startsWith('#') || potentialColour.length !== 7) {
      return null;
    }

    return potentialColour;
}

export function assertUnreachable(x: never, errorMessage?: string): never {
  errorMessage ||= `This should be unreachable. Unexpected value ${JSON.stringify(x)}`;
  throw new Error(errorMessage);
}

export function ensureNotNullish<T>(value: T | undefined | null, errorMessage?: string): T {
  if (isNotDefined(value)) {
    throw new Error(errorMessage || `Expected value to not be nullish but it was`);
  }
  return value;
}

export function isEmptyObject(value: object): boolean {
    for (const prop in value) {
        if (Object.hasOwn(value, prop)) {
            return false;
        }
    }

    return true;
}

export function getAbsolutePercentageString(dividend: number, divisor: number): string {
    return `${getAbsolutePercentage(dividend, divisor)}%`;
}

export function getAbsolutePercentage(dividend: number, divisor: number): number {
    if (dividend === 0) {
        return 0;
    }

    if (divisor === 0) {
        throw new Error(`Cannot divide by zero`);
    }

    return Math.round(dividend / divisor * 100);
}

export function lowercaseFirstLetter(input: string): string {
    if (input.length === 0) {
        return input;
    }

    return input[0].toLocaleLowerCase() + input.slice(1);
}

export function normalizeForSearch(input: string): string {
    return input.normalize("NFD")
        .replace(/\p{Diacritic}/gu, "")
        .replaceAll('ı', 'i')
        .replaceAll('ł', 'l')
        .replaceAll('ø', 'o')
        .replaceAll('æ', 'ae')
        .replace(/([\u2700-\u27BF]|[\uE000-\uF8FF]|\uD83C[\uDC00-\uDFFF]|\uD83D[\uDC00-\uDFFF]|[\u2011-\u26FF]|\uD83E[\uDD10-\uDDFF])/g, '')
        .toLocaleLowerCase();
}