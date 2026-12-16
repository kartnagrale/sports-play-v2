package com.neml.badminton.controller;

import com.neml.badminton.service.TeamLogoService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.*;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import java.util.UUID;

@RestController
@RequiredArgsConstructor
@RequestMapping("/api/championships/{championshipId}")
public class TeamLogoController {
    private final TeamLogoService logos;

    @PutMapping(value="/admin/teams/{id}/logo", consumes=MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("@championshipSecurity.canManage(#championshipId, authentication)")
    public void upload(@PathVariable UUID championshipId, @PathVariable UUID id, @RequestParam MultipartFile file) {
        logos.replace(championshipId, id, file);
    }

    @DeleteMapping("/admin/teams/{id}/logo")
    @PreAuthorize("@championshipSecurity.canManage(#championshipId, authentication)")
    public void remove(@PathVariable UUID championshipId, @PathVariable UUID id) {
        logos.replace(championshipId, id, null);
    }

    @GetMapping("/teams/{id}/logo")
    @PreAuthorize("@championshipSecurity.canView(#championshipId, authentication)")
    public ResponseEntity<byte[]> image(@PathVariable UUID championshipId, @PathVariable UUID id, @RequestParam UUID version) {
        return ResponseEntity.ok().contentType(MediaType.IMAGE_JPEG)
                .cacheControl(CacheControl.noStore().cachePrivate()).body(logos.read(championshipId, id, version));
    }
}
