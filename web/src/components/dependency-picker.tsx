import { useState } from 'preact/hooks';
import { SearchPicker } from './search-picker';

/*
 * "Add dependency" (add-work-order D8): the changes that can be chosen, active ones first
 * because only those hold Implement back.
 */

/** The popup's width (`w-72`), to open it leftwards when it would pass the section's edge. */
const PANEL_WIDTH = 288;

export function DependencyPicker({
  change,
  choices,
  active,
  onChoose,
}: {
  change: string;
  choices: string[];
  /** Names of the active changes; every other choice is archived. */
  active: string[];
  onChoose: (name: string) => void;
}) {
  const [leftwards, setLeftwards] = useState(false);
  const group = (label: string, isActive: boolean) => ({
    label,
    options: choices
      .filter((name) => active.includes(name) === isActive)
      .map((name) => ({ value: name, name })),
  });
  return (
    <SearchPicker
      label={`Add a dependency to ${change}`}
      search="Search changes"
      list="Changes"
      icon="plus"
      text="Add dependency"
      groups={[group('Active', true), group('Archived', false)]}
      // On a narrow screen the popup takes the width of the row, which is then its anchor.
      wrapper="sm:relative"
      popup={`top-full mt-1 w-full sm:w-72 ${leftwards ? 'sm:left-auto sm:right-0' : ''}`}
      onOpen={(button) => {
        const edge = button.closest('section')?.getBoundingClientRect().right ?? Infinity;
        setLeftwards(button.getBoundingClientRect().left + PANEL_WIDTH > edge);
      }}
      onChoose={onChoose}
    />
  );
}
