package com.neml.badminton.service;

import com.neml.badminton.entity.Team;
import com.neml.badminton.repository.*;
import com.neml.badminton.websocket.AuctionBroadcaster;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;
import java.io.IOException;
import java.util.*;

@Service
@RequiredArgsConstructor
@Slf4j
public class TeamLogoService {
    private final TeamRepository teams;
    private final ChampionshipRepository championships;
    private final AuctionRepository auctions;
    private final AuctionBroadcaster broadcaster;
    private final PlayerPhotoStorage storage;
    private final PlayerImageProcessor images;

    private String prefix(UUID cid, UUID id) {
        return "/championships/" + cid + "/teams/" + id + "/logo?version=";
    }

    private Team team(UUID cid, UUID id) {
        return teams.findByIdAndChampionshipId(id, cid).orElseThrow(this::missing);
    }

    @Transactional
    public void replace(UUID cid, UUID id, MultipartFile file) {
        byte[] bytes = file == null ? null : images.normalizeLogo(file);
        championships.findByIdForUpdate(cid).orElseThrow(this::missing);
        Team team = team(cid, id);
        String old = team.getLogoUrl();
        String prefix = prefix(cid, id);
        UUID key = bytes == null ? null : UUID.randomUUID();
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override public void afterCompletion(int status) {
                try {
                    if (status == STATUS_ROLLED_BACK && key != null) storage.delete(key);
                    if (status == STATUS_COMMITTED && old != null && old.startsWith(prefix))
                        storage.delete(UUID.fromString(old.substring(prefix.length())));
                } catch (IOException | IllegalArgumentException e) {
                    log.warn("Could not clean up team logo for {}", id, e);
                }
            }
        });
        try {
            if (key != null) storage.put(key, bytes);
        } catch (IOException e) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Logo storage unavailable. Please retry.");
        }
        team.setLogoUrl(key == null ? null : prefix + key);
        teams.saveAndFlush(team);
        auctions.findAllByChampionshipIdOrderByCreatedAtDesc(cid).stream().findFirst().ifPresent(auction ->
                broadcaster.broadcastEvent(cid, auction.getId(), "TEAM_LOGO_UPDATED", Map.of("teamId", id)));
    }

    @Transactional(readOnly=true)
    public byte[] read(UUID cid, UUID id, UUID version) {
        if (!(prefix(cid, id) + version).equals(team(cid, id).getLogoUrl())) throw missing();
        try { return storage.read(version); }
        catch (IOException e) { throw missing(); }
    }

    private ResponseStatusException missing() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "Team logo not found");
    }
}
