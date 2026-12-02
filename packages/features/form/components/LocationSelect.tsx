import { useMemo } from "react";
import type { GroupBase, OptionProps, Props, SingleValue, SingleValueProps } from "react-select";
import { components } from "react-select";

import type { EventLocationType } from "@calcom/app-store/locations";
import { useIsPlatform } from "@calcom/atoms/hooks/useIsPlatform";
import invertLogoOnDark from "@calcom/lib/invertLogoOnDark";
import { Select } from "@calcom/ui/components/form";
import classNames from "@calcom/ui/classNames";
import { LinkIcon, MapIcon, MapPinIcon, PhoneIcon, VideoIcon } from "@coss/ui/icons";

export type LocationSelectCustomClassNames = {
  optionIcon?: string;
  optionLabel?: string;
  optionWrapper?: string;
  groupLabel?: string;
  selectWrapper?: string;
};

export type LocationOption = {
  label: string;
  value: EventLocationType["type"];
  icon?: string;
  disabled?: boolean;
  address?: string;
  credentialId?: number;
  teamName?: string;
  customClassNames?: LocationSelectCustomClassNames;
};

export type SingleValueLocationOption = SingleValue<LocationOption>;

export type GroupOptionType = GroupBase<LocationOption>;

const OptionWithIcon = ({
  icon,
  label,
  value,
  customClassNames,
}: {
  icon?: string;
  label: string;
  value: string;
  customClassNames?: LocationSelectCustomClassNames;
}) => {
  const isPlatform = useIsPlatform();

  const getIconFromValue = (value: string) => {
    switch (value) {
      case "phone":
        return <PhoneIcon className={classNames("h-3.5 w-3.5", customClassNames?.optionIcon)} />;
      case "userPhone":
        return <PhoneIcon className={classNames("h-3.5 w-3.5", customClassNames?.optionIcon)} />;
      case "inPerson":
        return <MapPinIcon className={classNames("h-3.5 w-3.5", customClassNames?.optionIcon)} />;
      case "attendeeInPerson":
        return <MapPinIcon className={classNames("h-3.5 w-3.5", customClassNames?.optionIcon)} />;
      case "link":
        return <LinkIcon className={classNames("h-3.5 w-3.5", customClassNames?.optionIcon)} />;
      case "somewhereElse":
        return <MapIcon className={classNames("h-3.5 w-3.5", customClassNames?.optionIcon)} />;
      default:
        return <VideoIcon className={classNames("h-3.5 w-3.5", customClassNames?.optionIcon)} />;
    }
  };

  if (isPlatform) {
    return (
      <div className={classNames("flex items-center gap-3", customClassNames?.optionWrapper)}>
        {getIconFromValue(value)}
        <span className={classNames("text-sm font-medium", customClassNames?.optionLabel)}>{label}</span>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-3">
      {icon && <img src={icon} alt="cover" className={classNames("h-3.5 w-3.5", invertLogoOnDark(icon))} />}
      <span className={classNames(" text-sm font-medium")}>{label}</span>
    </div>
  );
};

export default function LocationSelect({
  customClassNames,
  ...props
}: Props<LocationOption, false, GroupOptionType> & { customClassNames?: LocationSelectCustomClassNames }) {
  const isPlatform = useIsPlatform();
  const { innerClassNames: propsInnerClassNames, ...restProps } = props as typeof props & {
    innerClassNames?: {
      option?: string;
    };
  };
  // react-select takes components by reference. Memoised, they stay the same components between renders
  // and are only rebuilt when the class names change.
  const selectComponents = useMemo(
    () => ({
      // biome-ignore lint/correctness/noComponentHookFactories: needs customClassNames; identity is kept stable by useMemo
      Option: (optionProps: OptionProps<LocationOption, false, GroupOptionType>) => (
        <components.Option {...optionProps}>
          <div data-testid={`location-select-item-${optionProps.data.value}`}>
            <OptionWithIcon
              icon={optionProps.data.icon}
              label={optionProps.data.label}
              value={optionProps.data.value}
              customClassNames={customClassNames}
            />
          </div>
        </components.Option>
      ),
      // biome-ignore lint/correctness/noComponentHookFactories: needs customClassNames; identity is kept stable by useMemo
      SingleValue: (valueProps: SingleValueProps<LocationOption, false, GroupOptionType>) => (
        <components.SingleValue {...valueProps}>
          <div data-testid={`location-select-item-${valueProps.data.value}`}>
            <OptionWithIcon
              icon={valueProps.data.icon}
              label={valueProps.data.label}
              value={valueProps.data.value}
              customClassNames={customClassNames}
            />
          </div>
        </components.SingleValue>
      ),
    }),
    [customClassNames]
  );

  return (
    <Select<LocationOption>
      name="location"
      id="location-select"
      data-testid="location-select"
      innerClassNames={{
        ...propsInnerClassNames,
        option: classNames("mb-1 last:mb-0", propsInnerClassNames?.option),
      }}
      components={selectComponents}
      formatOptionLabel={(e, d) => (
        <div className="flex items-center gap-3">
          {e.icon && !isPlatform && (
            <img
              src={e.icon}
              alt="app-icon"
              className={classNames(e.icon.includes("-dark") && "dark:invert", "h-5 w-5")}
            />
          )}
          <span>{e.label}</span>
        </div>
      )}
      formatGroupLabel={(e) => (
        <p className={classNames("text-default text-xs font-medium", customClassNames?.groupLabel)}>
          {e.label}
        </p>
      )}
      {...restProps}
    />
  );
}
