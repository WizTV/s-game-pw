using ScrabbleBackend.Controllers;
using ScrabbleBackend.WordDictionaries;
using ScrabbleBackend.Game;
using Microsoft.AspNetCore.RateLimiting;
using System.Threading.RateLimiting;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddSingleton<SjpDictionary>();
builder.Services.AddSingleton<IWordDictionary>(services => services.GetRequiredService<SjpDictionary>());
builder.Services.AddHttpClient("sjp", client =>
{
    client.Timeout = TimeSpan.FromSeconds(15);
    client.DefaultRequestHeaders.UserAgent.ParseAdd("PolskieScrabble/1.0");
});
builder.Services.AddSingleton<GameEngine>();
builder.Services.AddSingleton<BotPlayer>();
builder.Services.AddSingleton<GameRooms>();
builder.Services.AddProblemDetails();
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.AddPolicy("create", context => RateLimitPartition.GetFixedWindowLimiter(
        context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 20, Window = TimeSpan.FromMinutes(1) }));
});

// Add services to the container.
// Learn more about configuring OpenAPI at https://aka.ms/aspnet/openapi
builder.Services.AddOpenApi();

var app = builder.Build();
app.UseExceptionHandler();
app.UseRateLimiter();
app.Use(async (context, next) =>
{
    if (context.Request.Path.StartsWithSegments("/api"))
        context.Response.Headers.CacheControl = "no-store";
    await next(context);
});
app.UseDefaultFiles();
app.UseStaticFiles();

// Configure the HTTP request pipeline.
if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
    app.UseSwaggerUI(options => { options.SwaggerEndpoint("/openapi/v1.json", "v1"); });
}

new WordsController().MapAll(app);

string Token(HttpContext context) => context.Request.Headers.Authorization.ToString() is var header &&
    header.StartsWith("Bearer ", StringComparison.Ordinal) ? header[7..] : "";

IResult Handle(Func<object> action)
{
    try { return Results.Ok(action()); }
    catch (GameRuleException exception) { return Results.BadRequest(new { message = exception.Message }); }
    catch (KeyNotFoundException exception) { return Results.NotFound(new { message = exception.Message }); }
    catch (UnauthorizedAccessException exception) { return Results.Json(new { message = exception.Message }, statusCode: 401); }
}

app.MapGet("/api/health", () => Results.Ok(new { status = "ok" }));
app.MapGet("/api/dictionary", (SjpDictionary dictionary) => Results.Ok(dictionary.Status));
app.MapPost("/api/games", (CreateGameRequest request, GameRooms rooms) =>
    Handle(() => rooms.Create(request))).RequireRateLimiting("create");
app.MapPost("/api/games/{code}/join", (string code, JoinGameRequest request, GameRooms rooms) =>
    Handle(() => rooms.Join(code, request))).RequireRateLimiting("create");
app.MapGet("/api/games/{code}", (string code, HttpContext context, GameRooms rooms) =>
    Handle(() => rooms.Read(code, Token(context))));
app.MapPost("/api/games/{code}/actions", (string code, ActionRequest request, HttpContext context, GameRooms rooms) =>
    Handle(() => rooms.Act(code, Token(context), request)));
app.Map("/api/{**path}", () => Results.NotFound(new { message = "Nie znaleziono endpointu API." }));
app.MapFallbackToFile("index.html");

// Load the dictionary and saved rooms before accepting the first game request.
await app.Services.GetRequiredService<SjpDictionary>().InitializeAsync();
app.Services.GetRequiredService<GameRooms>();
app.Run();
