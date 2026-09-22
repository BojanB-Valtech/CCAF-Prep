---
paths:
  - "infra/**/*"
  - "*.Dockerfile"
---

# Deployment

- Terraform plans are reviewed by a second person before apply. Never `-auto-approve`.
- Images are tagged with the git SHA, never `latest`.
- Migrations run as a separate job before the rollout, and must be backward
  compatible with the previous release.
- Rollback is `make rollback ENV=<env>`; it reverts the image, not the schema.
