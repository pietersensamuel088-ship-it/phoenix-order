import { List, Text } from '@mantine/core';
import { Code, GuideLink, InfoPage, Section } from './about';

export function GuideConsoleLogPage() {
  return <InfoPage title="Setting up GMod Console Logging" subtitle="Make Garry's Mod write console.log so Phoenix can read it.">
    <Section title="Steps">
      <List type="ordered" spacing="xs" size="sm">
        <List.Item>Open Steam Library, find <b>Garry's Mod</b>, open <b>Properties</b>.</List.Item>
        <List.Item>In <b>Launch Options</b> add this, with a space before it and no extra flags:<Code>-condebug</Code></List.Item>
        <List.Item>Launch the game once, then close it.</List.Item>
        <List.Item>The file is created here (default Steam library):<Code>C:\Program Files (x86)\Steam\steamapps\common\GarrysMod\garrysmod\console.log</Code>Other libraries use the same <code>steamapps\common\GarrysMod\garrysmod</code> tail.</List.Item>
        <List.Item>Test: launch the game, open the console (<code>~</code>) and type <code>echo PHX_TEST</code>. Close the game and check that console.log contains that line.</List.Item>
      </List>
    </Section>
    <Section title="Notes">
      <Text size="sm">Some servers do not print every line, so a few events may never reach the log. If the tray cannot find the file, see <GuideLink to="/guide/tray-file-loading">tray file loading</GuideLink> or the <GuideLink to="/guide/browser-picker">browser file picker</GuideLink>.</Text>
    </Section>
  </InfoPage>;
}
