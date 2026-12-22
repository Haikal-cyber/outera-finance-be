import {
  BadRequestException,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { diskStorage } from 'multer';
import { randomUUID } from 'crypto';
import { extname, join } from 'path';
import { existsSync, mkdirSync, renameSync, rmSync, createReadStream } from 'fs';
import type { Response } from 'express';
import { CurrentUser, RequirePermissions } from '../../common/auth/decorators';
import { PrismaService } from '../../common/prisma/prisma.service';
import { TenantContext } from '../../common/tenant/tenant-context.service';

const ALLOWED = new Set([
  'application/pdf',
  'image/png', 'image/jpeg', 'image/webp', 'image/gif',
]);
const UPLOAD_ROOT = join(process.cwd(), 'uploads');
const storedPath = (tenantId: string, attId: string, fileName: string) =>
  join(UPLOAD_ROOT, tenantId, `${attId}${extname(fileName).toLowerCase()}`);

@ApiTags('attachments')
@ApiBearerAuth()
@Controller({ path: 'attachments', version: '1' })
export class AttachmentsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenant: TenantContext,
  ) {}

  @Get()
  list(@Query('entity_type') entityType: string, @Query('entity_id') entityId: string) {
    return this.prisma.attachment.findMany({
      where: { tenant_id: this.tenant.tenantId!, entity_type: entityType, entity_id: entityId },
      orderBy: { created_at: 'asc' },
    });
  }

  @Post()
  @RequirePermissions('sales:write')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: (req, file, cb) => {
          const dir = join(UPLOAD_ROOT, 'tmp');
          if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
          cb(null, dir);
        },
        filename: (req, file, cb) => cb(null, randomUUID()),
      }),
      limits: { fileSize: 5 * 1024 * 1024 },
      fileFilter: (req, file, cb) => {
        if (!ALLOWED.has(file.mimetype)) {
          return cb(new BadRequestException('Hanya PDF atau gambar (PNG/JPG/WebP)'), false);
        }
        cb(null, true);
      },
    }),
  )
  async upload(
    @UploadedFile() file: { originalname: string; mimetype: string; size: number; path: string },
    @Query('entity_type') entityType: string,
    @Query('entity_id') entityId: string,
  ) {
    if (!file) throw new BadRequestException('File wajib diisi');
    if (!entityType || !entityId) throw new BadRequestException('entity_type & entity_id wajib');
    const tenantId = this.tenant.tenantId!;
    const att = await this.prisma.attachment.create({
      data: {
        tenant_id: tenantId,
        entity_type: entityType,
        entity_id: entityId,
        file_name: file.originalname,
        mime_type: file.mimetype,
        size: file.size,
        url: `/api/v1/attachments/${''}/file`,
      },
    });
    const dir = join(UPLOAD_ROOT, tenantId);
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    renameSync(file.path, storedPath(tenantId, att.id, file.originalname));
    return this.prisma.attachment.update({
      where: { id: att.id },
      data: { url: `/api/v1/attachments/${att.id}/file` },
    });
  }

  @Get(':id/file')
  async download(@Param('id') id: string, @Res() res: Response) {
    const tenantId = this.tenant.tenantId!;
    const att = await this.prisma.attachment.findFirst({ where: { id, tenant_id: tenantId } });
    if (!att) throw new NotFoundException('Lampiran tidak ditemukan');
    const full = storedPath(tenantId, att.id, att.file_name);
    if (!existsSync(full)) throw new NotFoundException('File tidak ditemukan');
    res.setHeader('content-type', att.mime_type ?? 'application/octet-stream');
    res.setHeader('content-disposition', `inline; filename="${encodeURIComponent(att.file_name)}"`);
    createReadStream(full).pipe(res);
  }

  @Delete(':id')
  @RequirePermissions('sales:write')
  async remove(@Param('id') id: string) {
    const tenantId = this.tenant.tenantId!;
    const att = await this.prisma.attachment.findFirst({ where: { id, tenant_id: tenantId } });
    if (!att) throw new NotFoundException('Lampiran tidak ditemukan');
    rmSync(storedPath(tenantId, att.id, att.file_name), { force: true });
    await this.prisma.attachment.delete({ where: { id } });
    return { ok: true };
  }
}
