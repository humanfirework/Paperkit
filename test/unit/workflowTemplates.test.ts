import { describe, expect, it } from 'vitest';
import { WORKFLOW_TEMPLATES } from '../../src/modules/workflows/templates';
import { getModuleDef } from '../../src/modules/workflows/moduleRegistry';
import { isAssignable } from '../../src/modules/workflows/portCompatibility';

// src/test — starter workflow graphs must reference real module types and
// only connect ports the canvas would accept.

describe('workflow templates', () => {
  it('reference registered modules and compatible ports', () => {
    expect(WORKFLOW_TEMPLATES.length).toBeGreaterThan(0);

    for (const template of WORKFLOW_TEMPLATES) {
      for (const node of template.nodes) {
        expect(
          getModuleDef(node.type),
          `${template.id}: unknown module ${node.type}`,
        ).toBeTruthy();
      }

      for (const edge of template.edges) {
        expect(edge.from).toBeGreaterThanOrEqual(0);
        expect(edge.to).toBeGreaterThanOrEqual(0);
        expect(edge.from).toBeLessThan(template.nodes.length);
        expect(edge.to).toBeLessThan(template.nodes.length);

        const source = getModuleDef(template.nodes[edge.from].type);
        const target = getModuleDef(template.nodes[edge.to].type);
        expect(source, `${template.id}: missing source module`).toBeTruthy();
        expect(target, `${template.id}: missing target module`).toBeTruthy();

        const sourcePort = source?.outputs.find(
          (port) => port.id === edge.fromPort,
        );
        const targetPort = target?.inputs.find(
          (port) => port.id === edge.toPort,
        );
        expect(
          sourcePort,
          `${template.id}: missing output port ${edge.fromPort}`,
        ).toBeTruthy();
        expect(
          targetPort,
          `${template.id}: missing input port ${edge.toPort}`,
        ).toBeTruthy();
        expect(
          isAssignable(sourcePort!.type, targetPort!.type),
          `${template.id}: ${sourcePort!.type} → ${targetPort!.type}`,
        ).toBe(true);
      }
    }
  });
});
