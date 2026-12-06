using System;
using System.Collections.Generic;
using System.Net.Http;
using Michitai.Multiplayer;
using Michitai.Multiplayer.Regions;
using Michitai.Multiplayer.Rooms;
using UnityEngine;

public sealed class RoomRadar : MonoBehaviour
{
    [Serializable] public class Rules { public string mode; }
    private static readonly HttpClient Http = new HttpClient();
    private string key = "", status = "Enter your test game's public token.";
    private bool loading;
    private Vector2 scroll;
    private readonly List<string> rows = new List<string>();

    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    private static void Launch() => new GameObject("Room Radar").AddComponent<RoomRadar>();

    private void OnGUI()
    {
        GUILayout.BeginArea(new Rect(16, 16, Mathf.Min(540, Screen.width - 32), Screen.height - 32), GUI.skin.box);
        GUILayout.Label("ROOM RADAR   /   Open rooms");
        GUI.enabled = !loading;
        key = GUILayout.PasswordField(key, '*');
        GUI.enabled = !loading && !string.IsNullOrWhiteSpace(key);
        if (GUILayout.Button(loading ? "Searching..." : "Refresh rooms")) RefreshRooms();
        GUI.enabled = true;
        GUILayout.Label(status);
        scroll = GUILayout.BeginScrollView(scroll);
        foreach (var row in rows) GUILayout.Label(row);
        GUILayout.EndScrollView();
        GUILayout.EndArea();
    }

    private async void RefreshRooms()
    {
        loading = true;
        rows.Clear();
        status = "Resolving game region...";
        var token = key.Trim();
        var ct = destroyCancellationToken;
        try
        {
            var home = await Regions.ResolveGame(new Client(token, httpClient: Http), token, ct);
            if (!home.success || string.IsNullOrEmpty(home.node?.api_url))
                throw new InvalidOperationException("Check the public token and home region.");
            var client = new Client(token, baseUrl: home.node.api_url, httpClient: Http);
            var result = await Rooms.GetRoomsAsync<Rules>(client, ct: ct);
            if (!result.success) throw new InvalidOperationException("Room listing failed.");
            foreach (var room in result.rooms)
                rows.Add($"{room.room_name}   {room.current_players}/{room.max_players}   ID {room.room_id}");
            status = $"{home.region}   /   {rows.Count} rooms returned (up to 20)";
        }
        catch (OperationCanceledException) { status = "Request cancelled or timed out."; }
        catch (InvalidOperationException ex) { status = ex.Message; }
        catch (Exception) { status = "Could not load rooms. Check network access."; }
        finally { loading = false; }
    }
}
