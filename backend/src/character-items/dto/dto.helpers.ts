export const isDefined = (_obj: unknown, value: unknown): boolean =>
  value !== undefined;

export const isDefinedAndNotNull = (_obj: unknown, value: unknown): boolean =>
  value !== undefined && value !== null;

export const trimString = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;
