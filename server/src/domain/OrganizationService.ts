// Organizacijos (kliento) nustatymai. Keisti gali tik administratorius,
// ir tik SAVO organizacijos – tenantId imamas iš žetono.
import type { AuthUser, TenantSettings } from './types.ts';
import type { TenantRepository } from './repositories.ts';
import { validateSettings } from './taskRules.ts';
import { ForbiddenError, NotFoundError } from '../errors.ts';

export class OrganizationService {
    private readonly tenants: TenantRepository;

    constructor(tenants: TenantRepository) {
        this.tenants = tenants;
    }

    getOrganization(actor: AuthUser): { id: string; name: string; settings: TenantSettings } {
        const tenant = this.tenants.findById(actor.tenantId);
        if (!tenant) throw new NotFoundError('Organizacija nerasta');
        return tenant;
    }

    updateSettings(actor: AuthUser, input: unknown): TenantSettings {
        // ROLĖS PATIKRA: veiksmas leidžiamas tik administratoriui.
        if (actor.role !== 'admin') {
            throw new ForbiddenError('Tik organizacijos administratorius gali keisti nustatymus');
        }
        const settings = validateSettings(input);
        this.tenants.updateSettings(actor.tenantId, settings);
        return settings;
    }
}
