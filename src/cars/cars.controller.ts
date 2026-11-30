import {
  Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query,
  UploadedFiles, UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth, ApiBody, ApiConsumes, ApiCreatedResponse, ApiNoContentResponse,
  ApiOkResponse, ApiTags,
} from '@nestjs/swagger';
import { Public } from '../common/decorators/public.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { UserRole } from '../common/enums/user-role.enum';
import { CarsService } from './cars.service';
import { CreateCarDto } from './dto/create-car.dto';
import { QueryCarDto } from './dto/query-car.dto';
import { UpdateCarDto } from './dto/update-car.dto';
import { CarPhoto } from './entities/car-photo.entity';
import { Car } from './entities/car.entity';
import { carPhotoMulterOptions, MAX_PHOTOS_PER_UPLOAD } from './multer.config';

@ApiTags('cars')
@Controller('cars')
export class CarsController {
  constructor(private readonly carsService: CarsService) {}

  /** Any authenticated user can create a car. */
  @Post()
  @ApiBearerAuth()
  @ApiCreatedResponse({ type: Car })
  create(@Body() dto: CreateCarDto) {
    return this.carsService.create(dto);
  }

  /** Public: anyone can browse cars (photos included). */
  @Public()
  @Get()
  @ApiOkResponse({ type: [Car] })
  findAll(@Query() query: QueryCarDto) {
    return this.carsService.findAll(query);
  }

  /** Public: anyone can view one car (photos included). */
  @Public()
  @Get(':id')
  @ApiOkResponse({ type: Car })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.carsService.findOne(id);
  }

  /** Any authenticated user can update a car. */
  @Patch(':id')
  @ApiBearerAuth()
  @ApiOkResponse({ type: Car })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCarDto) {
    return this.carsService.update(id, dto);
  }

  /** Admins only. Also deletes the car's photo files from disk. */
  @Delete(':id')
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @HttpCode(204)
  @ApiNoContentResponse()
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.carsService.remove(id);
  }

  // ---------- Photos ----------

  /**
   * Upload 1–5 photos for a car (multipart/form-data, field name "files").
   * Images only (jpeg/png/webp/gif), max 5 MB each. Auth required.
   * Files are saved to uploads/cars/ and served at the returned `url`.
   */
  @Post(':id/photos')
  @ApiBearerAuth()
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        files: {
          type: 'array',
          items: { type: 'string', format: 'binary' },
          description: `Up to ${MAX_PHOTOS_PER_UPLOAD} images, 5 MB each`,
        },
      },
      required: ['files'],
    },
  })
  @ApiCreatedResponse({ type: [CarPhoto] })
  @UseInterceptors(FilesInterceptor('files', MAX_PHOTOS_PER_UPLOAD, carPhotoMulterOptions))
  addPhotos(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFiles() files: Express.Multer.File[],
  ) {
    return this.carsService.addPhotos(id, files);
  }

  /** Public: list a car's photos, primary (cover) photo first. */
  @Public()
  @Get(':id/photos')
  @ApiOkResponse({ type: [CarPhoto] })
  findPhotos(@Param('id', ParseUUIDPipe) id: string) {
    return this.carsService.findPhotos(id);
  }

  /** Make one photo the car's primary (cover) photo. Auth required. */
  @Patch(':id/photos/:photoId/primary')
  @ApiBearerAuth()
  @ApiOkResponse({ type: [CarPhoto] })
  setPrimaryPhoto(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('photoId', ParseUUIDPipe) photoId: string,
  ) {
    return this.carsService.setPrimaryPhoto(id, photoId);
  }

  /** Delete one photo (row + file on disk). Auth required. */
  @Delete(':id/photos/:photoId')
  @ApiBearerAuth()
  @HttpCode(204)
  @ApiNoContentResponse()
  removePhoto(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('photoId', ParseUUIDPipe) photoId: string,
  ) {
    return this.carsService.removePhoto(id, photoId);
  }
}
