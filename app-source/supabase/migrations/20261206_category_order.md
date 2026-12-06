Live category ordering migration, December 6

Storage is additive nullable device_category_settings.category_order, scoped by device/playlist/media/provider generation. Each media entry contains enabled, mode, prefixes, ids, version. Null/missing is original server order. Server requires disabled and empty arrays; groups enabled and ids empty; manual enabled and prefixes empty. RPC accepts exactly four fields without version and uses expected_version plus provider_generation CAS.

Compatibility correction applied immediately. Active config preserves category_settings_version 1 and hc1_ revision prefix for the unchanged Universe CategoryPolicy reader. Digest adds order while retaining hidden/provider inputs. category_order is additive and ignored safely by existing readers. No app update is needed for existing hidden filtering.

Backup outside repo /home/kit/private-category-order-dec6/pre-migration.json mode0600 dir0700 SHA256 1b2a42898516902f6274324f7f301811510370cb8d915fb1feea565a9db4787a. Consistent repeatable-read export includes all39 public/device_private/auth tables plus function definitions, ACLs, columns, constraints, indexes, policies, relation ACLs and triggers. All table snapshots restored to isolated temporary tables and rolled back. This is not a full standalone disaster recovery rehearsal. Migration current-schema rollback rehearsal was additional postdeployment validation, not predeployment.

Actual DB synthetic rollback tests passed anon denial, authenticated nonadmin denial, no direct authenticated writes, admin saves, CAS/generation/device/media isolation, Arabic/TÜRKÇE normalization, malformed scalar/arrays/objects, duplicate normalized prefixes, bounds, leading zero IDs, hidden retention, active config export, unauthorized nonleakage and provider-change reset. Private auth base and ACL byte-identical. Existing snapshot/config/hidden RPC ACLs preserved. Anon private schema usage remains denied.

Sanitized actual rollback fixture export is /home/kit/private-category-order-dec6/compat-playlist.json. Only synthetic id/type/category fields, no credentials. It contains hidden live ID 7 and saved group/manual media settings for unchanged reader regression testing.

Initial reported commit905f5ee is absent from current shared checkout. Current files were recovered from existing untracked SQL/tests; documentation recreated and committed again. No UI/model edits belong to this backend task.
