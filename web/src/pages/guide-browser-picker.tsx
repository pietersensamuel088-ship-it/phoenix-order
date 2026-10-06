import { List, Text } from '@mantine/core';
import { Code, GuideLink, InfoPage, Section } from './about';

export function GuideBrowserPickerPage() {
  return <InfoPage title="Reading Console File in Browser" subtitle="Fallback for when the tray app cannot find or read your console.log.">
    <Section title="When to use it">
      <Text size="sm">Prefer the tray app. Use the browser only if the tray is not working. Running both at once is not recommended. You need Google Chrome or Microsoft Edge on your PC; Firefox, Safari and phones cannot watch files.</Text>
    </Section>
    <Section title="Steps">
      <List type="ordered" spacing="xs" size="sm">
        <List.Item>Make sure <GuideLink to="/guide/console-log">console logging</GuideLink> is on.</List.Item>
        <List.Item>Open the <GuideLink to="/member/alerts">Game Alerts page</GuideLink> in the member area.</List.Item>
        <List.Item>While the tray is not connected, click <b>Show fallback</b>.</List.Item>
        <List.Item>Click <b>Open console.log</b> and pick your file.</List.Item>
        <List.Item>Use <b>Re-read whole file</b> to import past events; <b>Stop</b> ends watching.</List.Item>
      </List>
    </Section>
    <Section title="Chrome blocks Program Files?">
      <Text size="sm" mb="xs">Chrome refuses files inside Program Files. Make a hard link elsewhere in Command Prompt, then pick the linked file. It is the same file.</Text>
      <Code>{'mklink /H "%USERPROFILE%\\Documents\\gmod-console.log" "C:\\Program Files (x86)\\Steam\\steamapps\\common\\GarrysMod\\garrysmod\\console.log"'}</Code>
    </Section>
  </InfoPage>;
}
