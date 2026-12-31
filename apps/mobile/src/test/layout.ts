import { screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

interface JsonNode {
  type: string;
  props: Record<string, unknown>;
  children: (JsonNode | string)[] | null;
}

const paddingTop = (style: unknown): number => {
  const flat = StyleSheet.flatten(style as never) as
    { paddingTop?: number; paddingVertical?: number; padding?: number } | undefined;
  return flat?.paddingTop ?? flat?.paddingVertical ?? flat?.padding ?? 0;
};

/**
 * Where the top spacing above an element comes from, in the rendered tree: `outside` is the
 * padding on the containers that do not scroll, `contentTop` the padding at the top of the
 * scrolled content, `below` any padding inside the content on the way to the element.
 * The element's offset from the top of the screen is the sum of the three.
 */
export function topSpacing(isTarget: (node: JsonNode) => boolean) {
  const path: JsonNode[] = [];
  const find = (node: JsonNode | string | (JsonNode | string)[] | null): boolean => {
    if (!node || typeof node === 'string') return false;
    if (Array.isArray(node)) return node.some(find);
    path.push(node);
    if (isTarget(node) || (node.children ?? []).some(find)) return true;
    path.pop();
    return false;
  };
  if (!find(screen.toJSON() as never)) throw new Error('element not found');
  const scrollAt = path.findIndex((n) => n.type === 'RCTScrollView');
  if (scrollAt < 0) throw new Error('not inside a ScrollView');
  const sum = (nodes: JsonNode[]) => nodes.reduce((t, n) => t + paddingTop(n.props.style), 0);
  return {
    outside: sum(path.slice(0, scrollAt + 1)),
    contentTop: paddingTop(path[scrollAt]?.props.contentContainerStyle),
    below: sum(path.slice(scrollAt + 1, -1)),
  };
}

export const byTestId = (id: string) => (n: JsonNode) => n.props.testID === id;
export const byText = (text: string) => (n: JsonNode) =>
  n.type === 'Text' && (n.children ?? []).includes(text);
