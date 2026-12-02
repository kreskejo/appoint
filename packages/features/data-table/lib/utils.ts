import type {
  SingleSelectFilterValue,
  MultiSelectFilterValue,
  TextFilterValue,
  NumberFilterValue,
  DateRangeFilterValue,
  FacetedValue,
} from "./types";
import {
  ZNumberFilterValue,
  ZSingleSelectFilterValue,
  ZMultiSelectFilterValue,
  ZTextFilterValue,
  ZDateRangeFilterValue,
} from "./types";

export const textFilter = (cellValue: unknown, filterValue: TextFilterValue) => {
  if (filterValue.data.operator === "isEmpty" && !cellValue) {
    return true;
  }

  if (typeof cellValue !== "string") {
    return false;
  }

  switch (filterValue.data.operator) {
    case "equals":
      return cellValue.toLowerCase() === (filterValue.data.operand || "").toLowerCase();
    case "notEquals":
      return cellValue.toLowerCase() !== (filterValue.data.operand || "").toLowerCase();
    case "contains":
      return cellValue.toLowerCase().includes((filterValue.data.operand || "").toLowerCase());
    case "notContains":
      return !cellValue.toLowerCase().includes((filterValue.data.operand || "").toLowerCase());
    case "startsWith":
      return cellValue.toLowerCase().startsWith((filterValue.data.operand || "").toLowerCase());
    case "endsWith":
      return cellValue.toLowerCase().endsWith((filterValue.data.operand || "").toLowerCase());
    case "isEmpty":
      return cellValue.trim() === "";
    case "isNotEmpty":
      return cellValue.trim() !== "";
    default:
      return false;
  }
};

export const isTextFilterValue = (filterValue: unknown): filterValue is TextFilterValue => {
  return ZTextFilterValue.safeParse(filterValue).success;
};

export const isMultiSelectFilterValue = (filterValue: unknown): filterValue is MultiSelectFilterValue => {
  return ZMultiSelectFilterValue.safeParse(filterValue).success;
};

export const isSingleSelectFilterValue = (filterValue: unknown): filterValue is SingleSelectFilterValue => {
  return ZSingleSelectFilterValue.safeParse(filterValue).success;
};

export const isNumberFilterValue = (filterValue: unknown): filterValue is NumberFilterValue => {
  return ZNumberFilterValue.safeParse(filterValue).success;
};

export const isDateRangeFilterValue = (filterValue: unknown): filterValue is DateRangeFilterValue => {
  return ZDateRangeFilterValue.safeParse(filterValue).success;
};

export const convertFacetedValuesToMap = (array: FacetedValue[]) => {
  return new Map<FacetedValue, number>(
    array.map((option) => [{ label: option.label, value: option.value, section: option.section }, 1])
  );
};

export const convertMapToFacetedValues = (map: Map<FacetedValue, number> | undefined) => {
  if (!map || !(map instanceof Map)) {
    return [];
  }
  return Array.from(map.keys()).map((option) => {
    if (typeof option === "string") {
      return { label: option, value: option, section: undefined };
    }
    return { label: option.label as string, value: option.value as string | number, section: option.section };
  });
};

export const CTA_CONTAINER_CLASS_NAME = "data_table_cta_container";
